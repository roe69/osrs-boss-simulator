import { describe, expect, it } from 'vitest';
import { CYCLES_PER_TICK, carryPoint, carryTurn } from '../shared';
import { embedCommand } from './embed';
import { ringLayout, sceneCarry } from './ring';
import { SAMPLE_SCENE } from './stageScene.sample';
import {
  CLICK_FRAMES, CLICK_LEAD, FRONT_SCENE_SHARE, SCENE_SPLAT_CYCLES, SPLAT_FONT, PLAYER_SEQS, besideTile, PLAYER_TOP, SCENE_LIMITS, sceneProps, createScenePlayer, parseScene, sceneAppearance, sceneManifest, standable, scenePoint, sceneScale, sceneTile, spriteFrameAt, walkTiles,
  type SceneAnchor, type SceneDefs, type StageScene,
} from './stageScene';
import { CROSS, HEADICONS_PRAYER, HITMARK, OVERHEAD_FRAME } from '../ui/draw/ids';

const error = (data: unknown): string => {
  const r = parseScene(data);
  return 'error' in r ? r.error : '';
};

const DEFS: SceneDefs = {
  // A helm covers the hair kit (wear position 8) as well as its own slot.
  obj: (id) => (id === 1163 ? { wearPos1: 0, wearPos2: 8, wearPos3: -1 } : id === 1127 ? { wearPos1: 4, wearPos2: 6, wearPos3: -1 } : undefined),
  npc: (id) => (id === 2668 ? { size: 1, standSeq: 77, name: 'Combat dummy' } : id === 9856 ? { size: 1, standSeq: -1, name: 'Grave' } : undefined),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};

/** A size 3 boss facing south (toward the viewer) at 100,100. */
const SOUTH: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

describe('stage scene parsing', () => {
  it('takes the sample scene and a minimal one', () => {
    expect(parseScene(SAMPLE_SCENE)).toEqual({ scene: SAMPLE_SCENE });
    expect(parseScene({ loop: 1 })).toEqual({ scene: { loop: 1 } });
  });

  it('refuses a bad loop, start or list', () => {
    expect(error(null)).toMatch(/not an object/);
    expect(error({ loop: 0 })).toMatch(/loop/);
    expect(error({ loop: SCENE_LIMITS.loop + 1 })).toMatch(/loop/);
    expect(error({ loop: 4, start: 4 })).toMatch(/start/);
    expect(error({ loop: 4, actors: {} })).toMatch(/actors: not a list/);
    expect(error({ loop: 4, items: new Array(SCENE_LIMITS.items + 1).fill({}) })).toMatch(/at most/);
  });

  it('checks each prop: one kind, ids, tiles in reach, unique names', () => {
    expect(error({ loop: 4, actors: [{ id: 'a', at: [0, 0] }] })).toMatch(/exactly one of player or npc/);
    expect(error({ loop: 4, actors: [{ id: 'a', npc: 1, player: [], at: [0, 0] }] })).toMatch(/exactly one/);
    expect(error({ loop: 4, actors: [{ id: 'a', npc: -1, at: [0, 0] }] })).toMatch(/npc id/);
    expect(error({ loop: 4, actors: [{ id: 'a', npc: 1, at: [0, SCENE_LIMITS.reach + 1] }] })).toMatch(/whole tiles/);
    expect(error({ loop: 4, actors: [{ id: 'a', npc: 1, at: [0.5, 0] }] })).toMatch(/whole tiles/);
    expect(error({ loop: 4, actors: [{ id: 'boss', npc: 1, at: [0, 0] }] })).toMatch(/not boss/);
    expect(error({ loop: 4, actors: [{ id: 'a', npc: 1, at: [0, 0] }], items: [{ id: 'a', item: 1, at: [0, 0] }] })).toMatch(/repeated/);
    expect(error({ loop: 4, items: [{ id: 'i', item: 1, at: [0, 0], scale: 0 }] })).toMatch(/scale/);
    expect(error({ loop: 4, locs: [{ id: 'l', loc: 1, at: [0, 0], rotation: 4 }] })).toMatch(/rotation/);
    expect(error({ loop: 4, sprites: [{ id: 's', sprite: 1 }] })).toMatch(/exactly one of at or on/);
    expect(error({ loop: 4, sprites: [{ id: 's', sprite: 1, on: 'nobody' }] })).toMatch(/names no actor/);
  });

  it('wants a walking path of neighbouring tiles that closes', () => {
    const walk = (path: unknown) => ({ loop: 4, actors: [{ id: 'a', npc: 1, at: [0, 0], path }] });
    expect(error(walk([[0, 0], [1, 0], [1, 1], [0, 1]]))).toBe('');
    expect(error(walk([[0, 0], [2, 0]]))).toMatch(/not next to/);
    expect(error(walk([[0, 0], [1, 0], [2, 0]]))).toMatch(/not next to/);
  });

  it('checks steps: tick in the loop, a real actor, references to props', () => {
    const one = (step: unknown) => ({ loop: 4, actors: [{ id: 'a', npc: 1, at: [0, 0] }], steps: [step] });
    expect(error(one({ at: 4 }))).toMatch(/at is 0..loop-1/);
    expect(error(one({ at: 0, seq: 5 }))).toMatch(/need an actor/);
    expect(error(one({ at: 0, actor: 'b', seq: 5 }))).toMatch(/names no actor/);
    expect(error(one({ at: 0, actor: 'boss', seq: 'attack' }))).toBe('');
    expect(error(one({ at: 0, actor: 'a', seq: 'swing' }))).toMatch(/seq is/);
    expect(error(one({ at: 0, actor: 'a', projectile: { id: 1, to: 'boss', ticks: 0 } }))).toMatch(/projectile/);
    expect(error(one({ at: 0, show: ['x'] }))).toMatch(/show names no prop/);
    expect(error(one({ at: 0, actor: 'boss', fade: { to: 255, ticks: 2 } }))).toMatch(/boss cannot fade/);
    expect(error(one({ at: 0, actor: 'a', fade: { to: 256, ticks: 2 } }))).toMatch(/fade/);
  });

  it('reads sim:scene messages, null included', () => {
    expect(embedCommand({ type: 'sim:scene', scene: { loop: 2 } })).toEqual({ type: 'sim:scene', scene: { loop: 2 } });
    expect(embedCommand({ type: 'sim:scene', scene: null })).toEqual({ type: 'sim:scene', scene: null });
    expect(embedCommand({ type: 'sim:scene' })).toBeNull();
  });
});

describe('stage scene assets', () => {
  it('lists every id the scene draws, the player seqs and the kits', () => {
    const m = sceneManifest(SAMPLE_SCENE, [0, 10]);
    expect(m.npcs).toEqual([2668, 9856]);
    expect(m.objs).toEqual([1163, 1127, 1079, 1201, 1333, 4131, 1059, 26241]);
    expect(m.seqs).toEqual(expect.arrayContaining([...Object.values(PLAYER_SEQS), 10092, 836]));
    expect(m.spotAnims).toEqual(expect.arrayContaining([368, 369]));
    expect(m.locs).toEqual([26185]);
    expect(m.sprites).toEqual([299, 440]);
    expect(m.kits).toEqual([0, 10]);
  });
});

describe('stage scene placement', () => {
  it('puts y = 0 on the row in front of the slot and x to the viewer right', () => {
    // Facing south: in front is y 99, the viewer (south of it, looking north) has east on the right.
    expect(sceneTile(SOUTH, [0, 0])).toEqual({ x: 101, y: 99, plane: 0 });
    expect(sceneTile(SOUTH, [2, 3])).toEqual({ x: 103, y: 96, plane: 0 });
    // Facing north (1024): in front is y 103, the viewer's right is west.
    const north = { ...SOUTH, orientation: 1024 };
    expect(sceneTile(north, [0, 0])).toEqual({ x: 101, y: 103, plane: 0 });
    expect(sceneTile(north, [2, 0])).toEqual({ x: 99, y: 103, plane: 0 });
    // Facing east (1536), a size 2 slot.
    expect(sceneTile({ ...SOUTH, size: 2, orientation: 1536 }, [0, 1])).toEqual({ x: 103, y: 101, plane: 0 });
  });

  it('centres a bigger footprint on its scene tile', () => {
    expect(sceneTile(SOUTH, [0, 0], 1, 3)).toEqual({ x: 100, y: 98, plane: 0 });
    expect(sceneTile(SOUTH, [0, 0], 1, 1, 2)).toEqual({ x: 101, y: 99, plane: 0 });
  });

  it('stands a worker on the tile next to a footprint, facing its centre', () => {
    const t = (x: number, y: number) => ({ x, y, plane: 0 });
    // A 3x3 at 100,98 and a worker wanting the tile two west of its centre: the tile at its west edge, facing east.
    expect(besideTile(t(100, 98), 3, 3, 1, t(99, 99))).toEqual({ tile: t(99, 99), orientation: 1536 });
    // Wanting a far corner: still along the edge, never diagonal.
    expect(besideTile(t(100, 98), 3, 3, 1, t(90, 106)).tile).toEqual(t(99, 100));
    // From the south: the row under it, facing north.
    expect(besideTile(t(100, 98), 1, 1, 1, t(100, 90))).toEqual({ tile: t(100, 97), orientation: 1024 });
    // Scaled 2x about its centre, a 1x1 at 100,98 covers 99.5..101.5: a 2x worker centres a tile out (98.5).
    expect(besideTile(t(100, 98), 1, 1, 2, t(95, 98)).tile).toEqual(t(98, 98));
  });

  it('puts an actor beside its loc and faces it, refusing a bad beside', () => {
    const s: StageScene = {
      loop: 2,
      actors: [{ id: 'me', player: [1163], at: [-3, 0], beside: 'rock' }],
      locs: [{ id: 'rock', loc: 7, at: [0, 0] }],
    };
    expect(parseScene(s)).toEqual({ scene: s });
    const f = createScenePlayer(s, SOUTH, { ...DEFS, loc: () => ({ sizeX: 3, sizeY: 3 }) }, 0).frame(0);
    expect(f.locs[0]!.tile).toEqual({ x: 100, y: 98, plane: 0 });
    expect(f.actors[0]).toMatchObject({ tile: { x: 99, y: 99, plane: 0 }, orientation: 1536 });
    expect(error({ ...s, actors: [{ ...s.actors![0]!, beside: 'me' }] })).toMatch(/beside/);
    expect(error({ ...s, actors: [{ ...s.actors![0]!, beside: 'nothing' }] })).toMatch(/beside/);
    expect(error({ ...s, actors: [{ ...s.actors![0]!, path: [[0, 1], [1, 1]] }] })).toMatch(/beside and path/);
  });

  it('spreads a scaled scene: k world tiles per scene tile, the front row k tiles deep', () => {
    expect(sceneTile(SOUTH, [0, 0], 3)).toEqual({ x: 101, y: 98, plane: 0 });
    expect(sceneTile(SOUTH, [1, 1], 3)).toEqual({ x: 104, y: 95, plane: 0 });
    // A player about half the tallest boss; 1x beside small bosses, capped.
    expect(sceneScale(300)).toBe(1);
    expect(sceneScale(928)).toBe(2);
    expect(sceneScale(1200)).toBe(3);
    expect(sceneScale(99999)).toBe(SCENE_LIMITS.scale);
  });

  it('fit=front scales a fixed scene against the tallest slot at the front share', () => {
    expect(sceneScale(495, FRONT_SCENE_SHARE)).toBe(1);
    expect(sceneScale(600, FRONT_SCENE_SHARE)).toBe(1);
    expect(sceneScale(928, FRONT_SCENE_SHARE)).toBe(2);
  });

  it('lists every prop where it stands round the slot, paths tile by tile, sprites left out', () => {
    const s = {
      loop: 4,
      actors: [{ id: 'me', player: [1], at: [0, 0] as const }, { id: 'pet', npc: 5, at: [2, 1] as const, path: [[2, 1], [3, 1]] as const }],
      items: [{ id: 'i', item: 1, at: [-1, 0] as const, height: 100 }],
      locs: [{ id: 'l', loc: 1, at: [0, 2] as const, hidden: true }],
      sprites: [{ id: 's', sprite: 1, at: [4, 4] as const }],
    };
    const p = sceneProps(s, 3, 2, (id) => (id === 5 ? 2 : 1));
    expect(p).toEqual([
      { x: 0, z: (1.5 + 1) * 128, radius: 128, top: PLAYER_TOP * 2, actor: true },
      { x: 512, z: (1.5 + 1 + 2) * 128, radius: 256, top: 256 * 2 },
      { x: 768, z: (1.5 + 1 + 2) * 128, radius: 256, top: 256 * 2 },
      { x: -256, z: (1.5 + 1) * 128, radius: 64, top: 164 * 2 },
      { x: 0, z: (1.5 + 1 + 4) * 128, radius: 128, top: PLAYER_TOP * 2 },
    ]);
    // A loaded loc counts at its posed size, never under a player's.
    const tall = sceneProps(s, 3, 2, () => 1, () => ({ radius: 300, top: 900 })).at(-1);
    expect(tall).toEqual({ x: 0, z: (1.5 + 1 + 4) * 128, radius: 600, top: 1800 });
    const small = sceneProps(s, 3, 2, () => 1, () => ({ radius: 10, top: 20 })).at(-1);
    expect(small).toEqual({ x: 0, z: (1.5 + 1 + 4) * 128, radius: 128, top: PLAYER_TOP * 2 });
    // A move's target is a loose prop: a camera keeps it in view without centring on it.
    const moved = sceneProps({ loop: 4, actors: [{ id: 'me', player: [1], at: [0, 0] as const }], steps: [{ at: 1, actor: 'me', move: { to: [3, 0] as const } }] }, 3, 1);
    expect(moved).toEqual([
      { x: 0, z: 2 * 128, radius: 64, top: PLAYER_TOP, actor: true },
      { x: 384, z: 2 * 128, radius: 64, top: PLAYER_TOP, loose: true },
    ]);
  });

  it('flags marked tiles, and on a tall stage frames frameTall with the props to centre on', () => {
    const s: StageScene = {
      loop: 4, actors: [{ id: 'me', player: [1], at: [1, 0] }], steps: [{ at: 1, marks: { tiles: [[-2, 0]], ticks: 2 } }],
      frame: [[-5, 0], [5, 0]], frameTall: [[-3, 0], [3, 0]],
    };
    expect(parseScene(s)).toEqual({ scene: s });
    expect(parseScene({ ...s, frameTall: [[0.5, 0]] })).toHaveProperty('error');
    // Wide: the frame alone, as ever.
    expect(sceneProps(s, 1, 1)).toEqual([{ x: -640, z: 128, radius: 64, top: PLAYER_TOP }, { x: 640, z: 128, radius: 64, top: PLAYER_TOP }]);
    // Tall: frameTall's tiles, then the props to aim at.
    expect(sceneProps(s, 1, 1, undefined, undefined, undefined, true, true)).toEqual([
      { x: -384, z: 128, radius: 64, top: PLAYER_TOP, frame: true },
      { x: 384, z: 128, radius: 64, top: PLAYER_TOP, frame: true },
      { x: -256, z: 128, radius: 64, top: 0, mark: true, aim: true },
      { x: 128, z: 128, radius: 64, top: PLAYER_TOP, actor: true, aim: true },
    ]);
    // No frame: the marked tile is listed, flagged.
    expect(sceneProps({ ...s, frame: undefined, frameTall: undefined }, 1, 1)[0]).toEqual({ x: -256, z: 128, radius: 64, top: 0, mark: true });
  });

  it('scales models, spotanim heights and items with the scene, never the boss', () => {
    const p = createScenePlayer({ ...SAMPLE_SCENE, scale: 2 }, SOUTH, DEFS, 0);
    const f = p.frame(2);
    expect(f.actors.every((a) => a.scale === 256)).toBe(true);
    expect(f.actors.find((a) => a.npcId === 2668)!.spotAnims[0]).toMatchObject({ spotAnimId: 369, height: 0 });
    expect(f.objs[0]).toMatchObject({ height: 320, scale: 384 });
    expect(f.locs[0]!.scale).toBe(256);
  });

  it('fills a walking loop in to single steps', () => {
    const t = (x: number, y: number) => ({ x, y, plane: 0 });
    expect(walkTiles([t(0, 0), t(2, 0), t(2, 2)])).toEqual([t(0, 0), t(1, 0), t(2, 0), t(2, 1), t(2, 2), t(1, 1)]);
  });

  it('dresses a player: items in their slots, kits under them dropped', () => {
    const a = sceneAppearance([1163, 1127, 999], DEFS, PLAYER_SEQS.stand);
    expect(a.worn).toEqual({ head: 1163, body: 1127 });
    // Hair (8), torso (4) and arms (6) are covered.
    expect(a.kits).toEqual([-1, 10, -1, -1, 33, 36, 42]);
    expect(a.standSeq).toBe(808);
  });
});

describe('player look', () => {
  const scene = (look: unknown) => ({ loop: 4, actors: [{ id: 'a', player: [1127], at: [0, 0], look }] });
  it('accepts a body and refuses what it cannot draw', () => {
    expect(parseScene(scene({ female: true, skin: 13, hair: 29, style: 10 }))).toHaveProperty('scene');
    expect(parseScene(scene({ skin: 14 }))).toHaveProperty('error');
    expect(parseScene(scene({ female: true, style: 57 }))).toHaveProperty('error');
    expect(parseScene(scene({ style: 57 }))).toHaveProperty('error');
    expect(parseScene(scene({ style: 1.5 }))).toHaveProperty('error');
    expect(parseScene(scene({ female: true, beard: 15 }))).toHaveProperty('error');
    expect(parseScene(scene({ beard: 15 }))).toHaveProperty('error');
    expect(parseScene(scene({ beard: -2 }))).toHaveProperty('error');
    expect(parseScene(scene({ colour: 1 }))).toHaveProperty('error');
  });
  it('builds female kits (the first jaw), a skin and hair colour, a hair style and no beard', () => {
    const f = sceneAppearance([], DEFS, 808, { female: true, skin: 3, hair: 7, style: 2 });
    expect(f.female).toBe(true);
    expect(f.kits).toEqual([47, 296, 56, 61, 67, 70, 79]);
    expect(f.colors).toEqual([7, 0, 0, 0, 3]);
    const m = sceneAppearance([], DEFS, 808, { style: 4, beard: -1 });
    // Clean shaven is the skin-only jaw 14: a male head with no jaw is open from nose to chin.
    expect(m.kits).toEqual([4, 14, 18, 26, 33, 36, 42]);
    expect(sceneAppearance([], DEFS, 808).colors).toEqual([0, 0, 0, 0, 0]);
  });
  it('keeps the original hair styles and adds the later ones after them, loading only the ones named', () => {
    // Originals keep their kits; Long curtains is male 15 (kit 134), female 18 (kit 179), as the game's table.
    expect(sceneAppearance([], DEFS, 808, { style: 9 }).kits[0]).toBe(9);
    expect(sceneAppearance([], DEFS, 808, { female: true, style: 10 }).kits[0]).toBe(55);
    expect(sceneAppearance([], DEFS, 808, { style: 15 }).kits[0]).toBe(134);
    expect(sceneAppearance([], DEFS, 808, { female: true, style: 18 }).kits[0]).toBe(179);
    expect(sceneAppearance([], DEFS, 808, { style: 56 }).kits[0]).toBe(220);
    expect(sceneAppearance([], DEFS, 808, { female: true, style: 56 }).kits[0]).toBe(173);
    const s = parseScene(scene({ style: 15 }));
    if (!('scene' in s)) throw new Error(s.error);
    const kits = sceneManifest(s.scene, []).kits ?? [];
    expect(kits).toContain(134);
    expect(kits).toContain(9);
    expect(kits).not.toContain(220);
    const plain = parseScene(scene({ style: 3 }));
    if (!('scene' in plain)) throw new Error(plain.error);
    expect(Math.max(...(sceneManifest(plain.scene, []).kits ?? []))).toBeLessThan(100);
  });
  it('accepts everyday clothes within each part and palette, per sex', () => {
    expect(parseScene(scene({ torso: 7, arms: 6, hands: 1, legs: 5, feet: 1, torsoColor: 28, legsColor: 28, feetColor: 5 }))).toHaveProperty('scene');
    expect(parseScene(scene({ female: true, torso: 4, arms: 5, hands: 1, legs: 8, feet: 0 }))).toHaveProperty('scene');
    expect(parseScene(scene({ torso: 19, arms: 16, legs: 21 }))).toHaveProperty('scene');
    expect(parseScene(scene({ female: true, torso: 19, arms: 16, legs: 21, feet: 1 }))).toHaveProperty('scene');
    for (const bad of [{ torso: 20 }, { arms: 17 }, { hands: 2 }, { legs: 22 }, { feet: 2 }, { torsoColor: 29 }, { legsColor: 29 }, { feetColor: 6 }, { female: true, torso: 20 }, { female: true, feet: 2 }, { legs: -1 }]) {
      expect(parseScene(scene(bad)), JSON.stringify(bad)).toHaveProperty('error');
    }
  });
  it('wears the chosen body kits and their colours, covered kits dropped', () => {
    const m = sceneAppearance([], DEFS, 808, { torso: 3, arms: 6, hands: 1, legs: 5, feet: 1, torsoColor: 9, legsColor: 4, feetColor: 2 });
    expect(m.kits).toEqual([0, 10, 21, 32, 34, 41, 43]);
    expect(m.colors).toEqual([0, 9, 4, 2, 0]);
    const f = sceneAppearance([], DEFS, 808, { female: true, torso: 2, legs: 8 });
    expect(f.kits).toEqual([45, 296, 58, 61, 67, 78, 79]);
  });
  it('keeps the original part and beard indexes and appends the later selectable kits', () => {
    expect(sceneAppearance([], DEFS, 808, { beard: 7 }).kits[1]).toBe(17);
    expect(sceneAppearance([], DEFS, 808, { beard: 8 }).kits[1]).toBe(111);
    expect(sceneAppearance([], DEFS, 808, { beard: 14 }).kits[1]).toBe(117);
    const m = sceneAppearance([], DEFS, 808, { torso: 19, arms: 16, legs: 21 });
    expect(m.kits).toEqual([0, 10, 259, 264, 33, 291, 42]);
    const f = sceneAppearance([], DEFS, 808, { female: true, torso: 19, arms: 16, legs: 21, feet: 1 });
    expect(f.kits).toEqual([45, 296, 273, 253, 67, 280, 80]);
  });
  it('gives a female look a jaw in its jaw slot, the skin-only 296 by default (her head is open without one)', () => {
    expect(sceneAppearance([], DEFS, 808, { female: true }).kits[1]).toBe(296);
    expect(sceneAppearance([], DEFS, 808, { female: true, beard: -1 }).kits[1]).toBe(-1);
    expect(sceneAppearance([], DEFS, 808, { female: true, beard: 0 }).kits[1]).toBe(292);
    expect(sceneAppearance([], DEFS, 808, { female: true, beard: 4 }).kits[1]).toBe(296);
    expect(sceneAppearance([], DEFS, 808, { female: true, beard: 14 }).kits[1]).toBe(306);
    expect(parseScene(scene({ female: true, beard: 4, feet: 1 }))).toHaveProperty('scene');
  });
  it('loads a later jaw or part kit only for a look that names it', () => {
    const kitsOf = (look: unknown): readonly number[] => {
      const s = parseScene(scene(look));
      if (!('scene' in s)) throw new Error(s.error);
      return sceneManifest(s.scene, []).kits ?? [];
    };
    const named = kitsOf({ female: true, beard: 4, feet: 1, torso: 19 });
    expect(named).toEqual(expect.arrayContaining([296, 80, 273, 79, 56]));
    const plain = kitsOf({ female: true });
    for (const k of [292, 80, 111, 273]) expect(plain).not.toContain(k);
    expect(plain).toEqual(expect.arrayContaining([10, 17, 79, 42, 78, 296]));
  });
});

describe('stage scene timeline', () => {
  const T0 = 50;
  const play = createScenePlayer(SAMPLE_SCENE, SOUTH, DEFS, T0);
  const C = CYCLES_PER_TICK;

  it('builds a tick once and gives the same frame back for it', () => {
    expect(play.frame(T0)).toBe(play.frame(T0));
    expect(play.frame(T0 + 1)).not.toBe(play.frame(T0));
  });

  it('plays each step at its tick in every loop', () => {
    const f0 = play.frame(T0);
    const me = f0.actors.find((a) => a.appearance)!;
    expect(me.actionSeq).toEqual({ seqId: 10092, startCycle: T0 * C });
    // Ice Barrage: no shot in flight on the cast tick; the shard falls onto the dummy from its own tile.
    expect(f0.projectiles).toHaveLength(0);
    const f1 = play.frame(T0 + 1);
    expect(f1.projectiles).toHaveLength(1);
    expect(f1.projectiles[0]).toMatchObject({ spotAnimId: 368, startCycle: (T0 + 1) * C, endCycle: (T0 + 2) * C, source: 'n100000', target: 'n100000' });
    expect(f1.projectiles[0]!.sourceTile).toEqual(f1.projectiles[0]!.targetTile);
    expect(me.key).toBe('p100000');
    // The boss's attack is its first showcase seq, facing the player.
    const f5 = play.frame(T0 + 5);
    expect(f5.boss.actionSeq).toMatchObject({ seqId: 555, startCycle: (T0 + 5) * C });
    expect(f5.boss.facing).toBe(me.key);
    // Next loop: the cast again, the boss's attack from the loop before still the last it played.
    const g = play.frame(T0 + 16);
    expect(g.actors.find((a) => a.appearance)!.actionSeq).toEqual({ seqId: 10092, startCycle: (T0 + 16) * C });
    expect(g.boss.actionSeq).toMatchObject({ seqId: 555, startCycle: (T0 + 5) * C });
  });

  it('shows and hides props from their step to the end of the loop', () => {
    const before = play.frame(T0 + 9);
    expect(before.actors.map((a) => a.name)).toEqual(['', 'Combat dummy']);
    expect(before.sprites.map((s) => s.sprite)).toEqual([299]);
    const after = play.frame(T0 + 10);
    expect(after.actors.map((a) => a.name)).toEqual(['Combat dummy', 'Grave']);
    expect(play.frame(T0 + 14).actors.find((a) => a.name === 'Grave')!.transparency).toEqual({ from: 0, to: 255, startCycle: (T0 + 13) * C, endCycle: (T0 + 16) * C });
    // A new loop starts from the props' own visibility.
    expect(play.frame(T0 + 16).actors.map((a) => a.name)).toEqual(['', 'Combat dummy']);
  });

  it('places locs and floating items on scene tiles; items turn at their spin', () => {
    const f = play.frame(T0);
    expect(f.locs).toEqual([{ id: 26185, tile: sceneTile(SOUTH, [-2, 2]), shape: 10, rotation: 0, seq: null, scale: 128 }]);
    expect(f.objs).toEqual([{ item: 26241, tile: sceneTile(SOUTH, [-2, 1]), height: 160, spin: 48 / C, scale: 192 }]);
  });

  it('walks a path one tile a tick, looping', () => {
    const s: StageScene = { loop: 8, actors: [{ id: 'w', npc: 2668, at: [0, 0], path: [[0, 0], [1, 0], [1, 1], [0, 1]] }] };
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    const a1 = p.frame(1).actors[0]!;
    expect(a1).toMatchObject({ moveMode: 'walk', prevTile: sceneTile(SOUTH, [0, 0]), tile: sceneTile(SOUTH, [1, 0]) });
    expect(p.frame(4).actors[0]!.tile).toEqual(sceneTile(SOUTH, [0, 0]));
  });

  it('starts an actor shown again afresh: no fade or seq from before its show', () => {
    const s: StageScene = {
      loop: 10,
      actors: [{ id: 'g', npc: 9856, at: [0, 0] }],
      steps: [{ at: 1, actor: 'g', seq: 5, fade: { to: 255, ticks: 1 } }, { at: 4, hide: ['g'] }, { at: 6, show: ['g'] }],
    };
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    expect(p.frame(2).actors[0]!.transparency).toBeDefined();
    const again = p.frame(7).actors[0]!;
    expect(again.transparency).toBeUndefined();
    expect(again.actionSeq).toBeNull();
  });

  it('sends each cast once per loop: one impact spotanim, the shot only in flight', () => {
    const s: StageScene = {
      loop: 9,
      actors: [{ id: 'me', player: [], at: [0, 0] }, { id: 'pk', player: [], at: [2, 1], face: 'me' }],
      steps: [
        { at: 0, actor: 'pk', seq: 10092, projectile: { id: 368, to: 'me', ticks: 2 } },
        { at: 2, actor: 'me', spot: { id: 377, height: 0 } },
      ],
    };
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    const impacts = (t: number) => p.frame(t).actors[0]!.spotAnims.map((x) => x.startCycle);
    expect(impacts(1)).toEqual([]);
    expect(impacts(2)).toEqual([2 * C]);
    expect(impacts(8)).toEqual([2 * C]);
    // Next loop: the last loop's impact (long over, the renderer drops it) and this loop's, never more.
    expect(impacts(11)).toEqual([2 * C, 11 * C]);
    expect(impacts(30)).toEqual([20 * C, 29 * C]);
    for (const t of [9, 10, 11]) expect(p.frame(t).projectiles.map((x) => x.startCycle)).toEqual([9 * C]);
    expect(p.frame(12).projectiles).toEqual([]);
  });

  it('fades from a given transparency: a body fading in when shown', () => {
    const s: StageScene = { loop: 10, actors: [{ id: 'g', npc: 9856, at: [0, 0] }], steps: [{ at: 2, actor: 'g', fade: { from: 255, to: 0, ticks: 2 } }] };
    expect(error(s)).toBe('');
    expect(error({ ...s, steps: [{ at: 2, actor: 'g', fade: { from: 256, to: 0, ticks: 2 } }] })).toMatch(/fade/);
    expect(createScenePlayer(s, SOUTH, DEFS, 0).frame(3).actors[0]!.transparency).toEqual({ from: 255, to: 0, startCycle: 2 * C, endCycle: 4 * C });
  });

  it('moves an actor to a tile from its step, running two tiles a tick, and starts the next loop where it stood', () => {
    const s: StageScene = {
      loop: 10, actors: [{ id: 'me', player: [], at: [0, 0], face: 'boss' }],
      steps: [{ at: 2, actor: 'me', move: { to: [3, 0], run: true } }, { at: 6, actor: 'me', move: { to: [0, 0] } }],
    };
    expect(error(s)).toBe('');
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    const at = (t: number) => p.frame(t).actors[0]!;
    expect(at(1)).toMatchObject({ tile: sceneTile(SOUTH, [0, 0]), moveMode: 'none', facing: 'n4' });
    expect(at(2)).toMatchObject({ tile: sceneTile(SOUTH, [2, 0]), prevTile: sceneTile(SOUTH, [0, 0]), moveMode: 'run', facing: null });
    expect(at(2).steps).toEqual([sceneTile(SOUTH, [1, 0]), sceneTile(SOUTH, [2, 0])]);
    expect(at(3)).toMatchObject({ tile: sceneTile(SOUTH, [3, 0]), moveMode: 'run' });
    expect(at(4)).toMatchObject({ tile: sceneTile(SOUTH, [3, 0]), moveMode: 'none', facing: 'n4' });
    // Walking back one tile a tick.
    expect(at(6)).toMatchObject({ tile: sceneTile(SOUTH, [2, 0]), moveMode: 'walk' });
    expect(at(8).tile).toEqual(sceneTile(SOUTH, [0, 0]));
    expect(at(10).tile).toEqual(sceneTile(SOUTH, [0, 0]));
    expect(error({ ...s, fixed: true, steps: [{ at: 1, actor: 'boss', move: { to: [1, 0] } }] })).toMatch(/move/);
    expect(error({ ...s, steps: [{ at: 1, move: { to: [1, 0] } }] })).toMatch(/actor/);
  });

  it('draws tile markers counting down to their last tick, then clears them', () => {
    const s: StageScene = { loop: 10, steps: [{ at: 1, marks: { tiles: [[0, 0], [1, 1]], ticks: 3 } }] };
    expect(error(s)).toBe('');
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    expect(p.frame(0).marks).toEqual([]);
    expect(p.frame(1).marks).toEqual([
      { tile: sceneTile(SOUTH, [0, 0]), size: 1, count: 3, colour: [255, 90, 30] },
      { tile: sceneTile(SOUTH, [1, 1]), size: 1, count: 3, colour: [255, 90, 30] },
    ]);
    expect(p.frame(3).marks.map((m) => m.count)).toEqual([1, 1]);
    expect(p.frame(4).marks).toEqual([]);
    expect(error({ loop: 10, steps: [{ at: 1, marks: { tiles: [], ticks: 3 } }] })).toMatch(/marks/);
    expect(error({ loop: 10, steps: [{ at: 1, marks: { tiles: [[0, 0]], ticks: 3, colour: [300, 0, 0] } }] })).toMatch(/marks/);
  });

  it('flies a projectile from a tile to a tile with no actor', () => {
    const s: StageScene = { loop: 10, steps: [{ at: 1, projectile: { id: 1357, from: [1, 0], to: [0, 0], ticks: 4, startHeight: 1000, endHeight: 0 } }] };
    expect(error(s)).toBe('');
    const pr = createScenePlayer(s, SOUTH, DEFS, 0).frame(2).projectiles[0]!;
    expect(pr).toMatchObject({ source: null, target: null, sourceTile: sceneTile(SOUTH, [1, 0]), targetTile: sceneTile(SOUTH, [0, 0]), startHeight: 1000, endHeight: 0, endCycle: 5 * C });
    expect(error({ loop: 10, steps: [{ at: 1, projectile: { id: 1, to: [0, 0], ticks: 1 } }] })).toMatch(/from/);
  });

  it('drops spotanims from before an actor is shown again', () => {
    const s: StageScene = {
      loop: 10,
      actors: [{ id: 'me', player: [], at: [0, 0] }],
      steps: [{ at: 1, actor: 'me', spot: { id: 369, height: 0 } }, { at: 3, hide: ['me'] }, { at: 5, show: ['me'] }],
    };
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    expect(p.frame(2).actors[0]!.spotAnims).toHaveLength(1);
    expect(p.frame(5).actors[0]!.spotAnims).toEqual([]);
  });

  it('opens on its start tick', () => {
    const p = createScenePlayer({ ...SAMPLE_SCENE, start: 10 }, SOUTH, DEFS, T0);
    expect(p.frame(T0).actors.map((a) => a.name)).toEqual(['Combat dummy', 'Grave']);
  });

  it('times sprite frames from their show, once or looping', () => {
    const s = { frames: [4, 5, 6, 7], frameMs: 100, once: true, startCycle: 100 };
    expect(spriteFrameAt(s, 99)).toBe(-1);
    expect(spriteFrameAt(s, 100)).toBe(4);
    // 20 ms a cycle: 10 cycles in is the third frame, 15 the fourth.
    expect(spriteFrameAt(s, 110)).toBe(6);
    expect(spriteFrameAt(s, 115)).toBe(7);
    expect(spriteFrameAt(s, 120)).toBe(-1);
    expect(spriteFrameAt({ ...s, once: false }, 120)).toBe(4);
  });
});

describe('arena floor', () => {
  const t = (x: number, y: number) => ({ x, y, plane: 0 });
  // Everything west of x 100 is a wall.
  const floor = (x: number) => x >= 100;
  it('stands an actor on the nearest walkable tile, and leaves a walkable one', () => {
    expect(standable(t(104, 100), floor)).toEqual(t(104, 100));
    expect(standable(t(97, 100), floor).x).toBe(100);
    expect(standable(t(97, 100), () => false)).toEqual(t(97, 100));
  });
  it('keeps the actors of a scene on the floor, walking and standing', () => {
    const scene: StageScene = {
      loop: 4,
      actors: [{ id: 'a', player: [1163], at: [-4, 3] }, { id: 'b', player: [1163], at: [0, 3] }],
      steps: [{ at: 1, actor: 'b', move: { to: [-6, 3] } }],
    };
    const f = createScenePlayer(scene, { ...SOUTH, floor: (x) => x >= 100 }, DEFS, 0);
    for (const tick of [0, 1, 2, 3]) for (const a of f.frame(tick).actors) expect(a.tile.x).toBeGreaterThanOrEqual(100);
  });
});

describe('boss death seq', () => {
  const S: StageScene = { loop: 4, steps: [{ at: 1, actor: 'boss', seq: 'death' }] };
  it('plays the boss despawn seq, or nothing without one', () => {
    expect(parseScene(S)).toEqual({ scene: S });
    const seqOf = (a: SceneAnchor) => createScenePlayer(S, a, DEFS, 0).frame(1).boss.actionSeq?.seqId;
    expect(seqOf({ ...SOUTH, deathSeq: 777 })).toBe(777);
    expect(seqOf(SOUTH)).toBeUndefined();
  });
});

describe('fixed stage scenes', () => {
  const FIXED: StageScene = {
    loop: 8, fixed: true,
    actors: [{ id: 'fan', player: [1163], at: [-1, 0], face: 'boss' }, { id: 'cheer', player: [1163], at: [1, 0] }],
    steps: [
      { at: 0, actor: 'boss', seq: 'attack' },
      { at: 2, actor: 'fan', projectile: { id: 368, to: 'boss', ticks: 2 } },
    ],
  };

  it('reads fixed as a boolean only', () => {
    expect(parseScene({ loop: 2, fixed: true })).toEqual({ scene: { loop: 2, fixed: true } });
    expect(error({ loop: 2, fixed: 1 })).toMatch(/fixed/);
    expect(embedCommand({ type: 'sim:scene', scene: FIXED })).toEqual({ type: 'sim:scene', scene: FIXED });
  });

  it('stands row 0 clear of the anchor\'s clear size rather than its own', () => {
    expect(sceneTile({ ...SOUTH, clear: 7 }, [0, 0])).toEqual({ x: 101, y: 97, plane: 0 });
    expect(sceneTile({ ...SOUTH, clear: 3 }, [0, 0])).toEqual(sceneTile(SOUTH, [0, 0]));
  });

  it('faces the boss by a fixed angle toward the anchor, and the boss faces no scene actor', () => {
    const f = createScenePlayer(FIXED, SOUTH, DEFS, 0).frame(0);
    const fan = f.actors[0]!;
    expect(fan.facing).toBeNull();
    // At (100,99), the boss centre (101.5,101.5) is north and a little east.
    expect(fan.orientation).toBeGreaterThan(1024);
    expect(fan.orientation).toBeLessThan(1280);
    expect(f.boss.facing).toBeNull();
    // Not fixed: the boss is a facing key.
    expect(createScenePlayer({ ...FIXED, fixed: false }, SOUTH, DEFS, 0).frame(0).actors[0]!.facing).toBe('n4');
  });

  it('bind makes a new ring boss the scene\'s boss without restarting the loop', () => {
    const p = createScenePlayer(FIXED, SOUTH, DEFS, 0);
    const before = p.frame(3);
    expect(before.boss.actionSeq).toMatchObject({ seqId: 555, startCycle: 0 });
    expect(before.projectiles[0]!.target).toBe('n4');
    p.bind({ key: 'n7', attackSeq: 777 });
    const after = p.frame(3);
    expect(after).not.toBe(before);
    expect(after.boss.actionSeq).toMatchObject({ seqId: 777, startCycle: 0 });
    expect(after.projectiles[0]!.target).toBe('n7');
    // Same place and loop tick.
    expect(after.actors.map((a) => a.tile)).toEqual(before.actors.map((a) => a.tile));
    expect(after.projectiles[0]!.startCycle).toBe(before.projectiles[0]!.startCycle);
  });

  it('a carry draws the origin slot\'s front at the camera focus\'s front, turned with it', () => {
    const ring = ringLayout(['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, group: 'g', size: 3, radius: 300 })), 6464, 6464);
    const front = (i: number, d: number): [number, number] => {
      const s = ring.slots[i]!, a = (s.orientation * Math.PI) / 1024;
      return [s.cx - Math.sin(a) * d, s.cy - Math.cos(a) * d];
    };
    for (const j of [0, 1, 3]) {
      const c = sceneCarry(ring, 1, j);
      const [x, y] = carryPoint(c, ...front(1, 4));
      const [ex, ey] = front(j, 4);
      expect(x).toBeCloseTo(ex, 1);
      expect(y).toBeCloseTo(ey, 1);
      expect(((ring.slots[1]!.orientation + carryTurn(c)) % 2048 + 2048) % 2048).toBeCloseTo(ring.slots[j]!.orientation, -1);
    }
    // Identity on the origin, and mid-turn the scene keeps its distance from the focus (a rigid move).
    expect(sceneCarry(ring, 1, 1).turn).toBe(0);
    const mid = sceneCarry(ring, 1, 1.5), [mx, my] = carryPoint(mid, ...front(1, 4));
    expect(Math.hypot(mx - mid.to.x, my - mid.to.y)).toBeCloseTo(4, 6);
  });
});

describe('stage scene clicks, overheads and scenery', () => {
  const C = CYCLES_PER_TICK;

  it('plays the yellow walk cross on a move\'s tile, clicked just before the step; click: false draws none', () => {
    const s: StageScene = {
      loop: 10, actors: [{ id: 'me', player: [], at: [0, 0] }],
      steps: [{ at: 2, actor: 'me', move: { to: [3, 0], run: true } }, { at: 6, actor: 'me', move: { to: [0, 0], click: false } }],
    };
    expect(error(s)).toBe('');
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    const cross = { sprite: CROSS, frames: CLICK_FRAMES, frameMs: 100, once: true, startCycle: 2 * C - CLICK_LEAD, tile: sceneTile(SOUTH, [3, 0]), on: null };
    expect(p.frame(0).sprites).toEqual([]);
    expect(p.frame(1).sprites).toMatchObject([cross]);
    expect(p.frame(2).sprites).toMatchObject([cross]);
    expect(p.frame(4).sprites).toEqual([]);
    expect(p.frame(6).sprites).toEqual([]);
    // Four frames of 100 ms, then nothing (the game's 0.4 s cross).
    expect([0, 5, 10, 15, 20].map((d) => spriteFrameAt(cross, 2 * C - CLICK_LEAD + d))).toEqual([0, 1, 2, 3, -1]);
    expect(sceneManifest(s, []).sprites).toEqual([CROSS]);
    expect(error({ ...s, steps: [{ at: 1, actor: 'me', move: { to: [1, 0], click: 1 } }] })).toMatch(/move/);
  });

  it('draws an overhead prayer over its actor from the loop start, changed or cleared by a step', () => {
    const s: StageScene = {
      loop: 10, actors: [{ id: 'me', player: [], at: [0, 0], overhead: 'missiles' }],
      steps: [{ at: 3, actor: 'me', overhead: 'magic' }, { at: 6, actor: 'me', overhead: null }],
    };
    expect(error(s)).toBe('');
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    const icon = (t: number) => p.frame(t).sprites.filter((v) => v.sprite === HEADICONS_PRAYER).map((v) => [v.frames[0], v.on]);
    expect(icon(0)).toEqual([[OVERHEAD_FRAME.ranged, 'p100000']]);
    expect(p.frame(0).actors[0]!.overhead).toBe('ranged');
    expect(icon(3)).toEqual([[OVERHEAD_FRAME.magic, 'p100000']]);
    expect(icon(6)).toEqual([]);
    expect(p.frame(6).actors[0]!.overhead).toBeNull();
    // The next loop opens on the actor's own again.
    expect(icon(10)).toEqual([[OVERHEAD_FRAME.ranged, 'p100000']]);
    expect(sceneManifest(s, []).sprites).toEqual([HEADICONS_PRAYER]);
    expect(error({ ...s, actors: [{ id: 'me', player: [], at: [0, 0], overhead: 'piety' }] })).toMatch(/overhead/);
    expect(error({ ...s, steps: [{ at: 1, overhead: 'melee' }] })).toMatch(/actor/);
    expect(error({ ...s, steps: [{ at: 1, actor: 'boss', overhead: 'melee' }] })).toMatch(/overhead/);
  });

  it('lays a ground patch under the scene and decor round it, neither in the camera fit', () => {
    const s: StageScene = {
      loop: 4, scale: 2, actors: [{ id: 'me', player: [], at: [0, 0] }],
      ground: { from: [3200, 3226, 0], size: [16, 12], at: [0, -1] },
      decor: [{ loc: 1276, at: [4, -3] }, { loc: 1124, at: [-4, -3], rotation: 1, scale: 64 }],
    };
    expect(error(s)).toBe('');
    const f = createScenePlayer(s, SOUTH, DEFS, 0).frame(0);
    expect(f.ground).toEqual({
      from: { x: 3200, y: 3226, plane: 0 }, w: 16, h: 12, ...scenePoint(SOUTH, [0, -1], 2), plane: 0, orientation: 0, scale: 2, fade: 3,
    });
    expect(createScenePlayer(s, SOUTH, DEFS, 0).frame(3).ground).toEqual(f.ground);
    expect(f.locs).toMatchObject([
      { id: 1276, tile: sceneTile(SOUTH, [4, -3], 2), scale: 256 },
      { id: 1124, tile: sceneTile(SOUTH, [-4, -3], 2), rotation: 1, scale: 128 },
    ]);
    // Decor and ground are left out of the fit; their ids load (the floor's regions alone).
    expect(sceneProps(s, 3, 2)).toEqual(sceneProps({ ...s, ground: undefined, decor: undefined }, 3, 2));
    const m = sceneManifest(s, []);
    expect(m.floors).toEqual([12850]);
    expect(m.locs).toEqual([1276, 1124]);
    expect(error({ ...s, ground: { from: [3200, 3226], size: [16, 12] } })).toMatch(/ground/);
    expect(error({ ...s, ground: { from: [3200, 3226, 0], size: [1, 12] } })).toMatch(/ground/);
    expect(error({ ...s, decor: [{ loc: 1276 }] })).toMatch(/decor/);
  });

  it('switches a player\'s worn items on a step\'s tick, back to its own at the next loop', () => {
    const s: StageScene = {
      loop: 10, actors: [{ id: 'me', player: [1163], at: [0, 0] }],
      steps: [{ at: 4, actor: 'me', wear: [1127] }],
    };
    expect(error(s)).toBe('');
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    const worn = (t: number) => p.frame(t).actors[0]!.appearance!.worn;
    expect(worn(3)).toEqual({ head: 1163 });
    expect(worn(4)).toEqual({ body: 1127 });
    expect(worn(9)).toEqual({ body: 1127 });
    expect(worn(10)).toEqual({ head: 1163 });
    expect(sceneManifest(s, []).objs).toEqual([1163, 1127]);
    expect(error({ ...s, steps: [{ at: 1, wear: [1] }] })).toMatch(/actor/);
    expect(error({ ...s, steps: [{ at: 1, actor: 'boss', wear: [1] }] })).toMatch(/player actor/);
    expect(error({ ...s, actors: [{ id: 'me', npc: 1, at: [0, 0] }], steps: [{ at: 1, actor: 'me', wear: [1] }] })).toMatch(/player actor/);
    expect(error({ ...s, steps: [{ at: 1, actor: 'me', wear: [-1] }] })).toMatch(/wear/);
  });

  it('shows a hitsplat on its actor for the splat\'s cycles, blue for 0 and red for damage', () => {
    const s: StageScene = {
      loop: 10, scale: 2, actors: [{ id: 'me', player: [], at: [0, 0] }],
      steps: [{ at: 2, actor: 'me', hit: { amount: 0 } }, { at: 3, actor: 'me', hit: { amount: 12 } }, { at: 9, actor: 'boss', hit: { amount: 5, kind: 'poison' } }],
    };
    expect(error(s)).toBe('');
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    expect(p.frame(1).splats).toEqual([]);
    expect(p.frame(2).splats).toEqual([{ on: 'p100000', kind: 'block', value: 0, startCycle: 2 * C, scale: 2 }]);
    expect(p.frame(3).splats.map((v) => [v.kind, v.value])).toEqual([['block', 0], ['damage', 12]]);
    // 50 cycles: still in the frame of the tick after (the draw cuts it at the cycle), gone two ticks on.
    expect(SCENE_SPLAT_CYCLES).toBe(50);
    expect(p.frame(4).splats.map((v) => v.value)).toEqual([12]);
    expect(p.frame(5).splats).toEqual([]);
    // The boss's splat is drawn at 1x and carries over the loop end.
    expect(p.frame(10).splats).toEqual([{ on: 'n4', kind: 'poison', value: 5, startCycle: 9 * C, scale: 1 }]);
    const m = sceneManifest(s, []);
    expect(m.sprites).toEqual([HITMARK.block, HITMARK.damage, HITMARK.poison]);
    expect(m.fonts).toEqual([SPLAT_FONT]);
    expect(error({ ...s, steps: [{ at: 1, actor: 'me', hit: { amount: -1 } }] })).toMatch(/hit/);
    expect(error({ ...s, steps: [{ at: 1, actor: 'me', hit: { amount: 1, kind: 'crit' } }] })).toMatch(/hit/);
    expect(error({ ...s, steps: [{ at: 1, hit: { amount: 1 } }] })).toMatch(/actor/);
  });

  it('stands an actor beside the boss at melee distance, again beside a fixed scene\'s new boss of another size', () => {
    const s: StageScene = { loop: 4, fixed: true, actors: [{ id: 'm', player: [], at: [0, 0], beside: 'boss' }, { id: 'r', player: [], at: [2, 1] }] };
    expect(error(s)).toBe('');
    const big: SceneAnchor = { ...SOUTH, clear: 5 };
    const p = createScenePlayer(s, big, DEFS, 0);
    // The size 3 boss covers 100..102 x 100..102; the actor's own tile is south of it, so it stands on y 99.
    expect(p.frame(0).actors[0]!.tile).toEqual({ x: 101, y: 99, plane: 0 });
    expect(p.frame(0).actors[0]!.orientation).toBe(1024);
    // A size 1 boss on the same centre (101, 101): beside it, not in front where it would hide the boss.
    p.bind({ key: 'n7', attackSeq: 1, size: 1 });
    expect(p.frame(1).actors[0]!.tile).toEqual({ x: 100, y: 101, plane: 0 });
    // A size 5 boss (99..103): further out.
    p.bind({ key: 'n8', attackSeq: 1, size: 5 });
    expect(p.frame(2).actors[0]!.tile).toEqual({ x: 101, y: 98, plane: 0 });
    // The other actor keeps its place.
    expect(p.frame(2).actors[1]!.tile).toEqual(sceneTile(big, [2, 1]));
    expect(error({ ...s, actors: [{ id: 'm', player: [], at: [0, 0], beside: 'nobody' }] })).toMatch(/beside/);
  });

  it('sets a projectile off its delay in client cycles after the step\'s tick', () => {
    const s: StageScene = {
      loop: 10, actors: [{ id: 'me', player: [], at: [0, 0] }],
      steps: [{ at: 1, projectile: { id: 1339, from: [4, -2], to: 'me', ticks: 2, delay: 32 } }],
    };
    expect(error(s)).toBe('');
    expect(createScenePlayer(s, SOUTH, DEFS, 0).frame(1).projectiles[0]).toMatchObject({ startCycle: C + 32, endCycle: 3 * C });
    const bad = (delay: unknown) => error({ ...s, steps: [{ at: 1, projectile: { id: 1339, from: [4, -2], to: 'me', ticks: 2, delay } }] });
    expect(bad(2 * C)).toMatch(/delay/);
    expect(bad(-1)).toMatch(/delay/);
  });

  it('lands a shot on its end cycle with its own progress and slope, and delays a map anim', () => {
    // A tile-to-tile shot as the game sends it: start 0, end 100 cycles, angle 0, progress 0; its impact sent with it.
    const s: StageScene = {
      loop: 10, actors: [{ id: 'me', player: [], at: [0, 0] }],
      steps: [
        { at: 1, projectile: { id: 525, from: [1, 0], to: [6, 2], ticks: 4, cycles: 100, slope: 0, progress: 0, startHeight: 230, endHeight: 360 } },
        { at: 1, mapAnim: { id: 1838, at: [6, 2], height: 24, delay: 100 } },
      ],
    };
    expect(error(s)).toBe('');
    const f = createScenePlayer(s, SOUTH, DEFS, 0).frame(2);
    expect(f.projectiles[0]).toMatchObject({ startCycle: C, endCycle: C + 100, slope: 0, progress: 0, startHeight: 230, endHeight: 360 });
    expect(f.mapAnims[0]).toMatchObject({ startCycle: C + 100, height: 24 });
    // Without them: ticks x 30, progress 64, slope 16, no delay.
    const plain = createScenePlayer({ ...s, steps: [{ at: 1, projectile: { id: 525, from: [1, 0], to: [6, 2], ticks: 4 } }, { at: 1, mapAnim: { id: 1838, at: [6, 2] } }] }, SOUTH, DEFS, 0).frame(2);
    expect(plain.projectiles[0]).toMatchObject({ endCycle: 5 * C, progress: 64, slope: 16 });
    expect(plain.mapAnims[0]!.startCycle).toBe(C);
    const shot = (p: object) => error({ ...s, steps: [{ at: 1, projectile: { id: 525, from: [1, 0], to: [6, 2], ticks: 4, ...p } }] });
    expect(shot({ cycles: 4 * C + 1 })).toMatch(/cycles/);
    expect(shot({ cycles: 20, delay: 20 })).toMatch(/cycles/);
    expect(shot({ progress: -1 })).toMatch(/progress/);
    expect(error({ ...s, steps: [{ at: 1, mapAnim: { id: 1838, at: [6, 2], delay: -5 } }] })).toMatch(/mapAnim/);
  });

  it('puts a point on the scene\'s axes before rounding to a tile', () => {
    expect(scenePoint(SOUTH, [0, 0])).toEqual({ x: 101.5, y: 99.5 });
    const p = scenePoint(SOUTH, [2, 1], 1);
    expect(sceneTile(SOUTH, [2, 1])).toEqual({ x: Math.floor(p.x), y: Math.floor(p.y), plane: 0 });
  });
});

describe('the boss faces who it attacks', () => {
  const T0 = 50;
  const scene: StageScene = {
    loop: 10,
    actors: [{ id: 'me', player: [], at: [3, 3] }, { id: 'pal', player: [], at: [-3, 3] }],
    steps: [
      { at: 2, actor: 'boss', seq: 'attack', projectile: { id: 1, to: 'pal', ticks: 2 } },
      { at: 6, actor: 'boss', seq: 'attack', projectile: { id: 1, to: 'me', ticks: 2 } },
    ],
  };
  const play = createScenePlayer(scene, SOUTH, DEFS, T0);
  const keys = play.frame(T0).actors.map((a) => a.key);
  it('turns to the player by default, then to the latest target', () => {
    expect(play.frame(T0).boss.facing).toBe(keys[0]);
    expect(play.frame(T0 + 3).boss.facing).toBe(keys[1]);
    expect(play.frame(T0 + 7).boss.facing).toBe(keys[0]);
  });
});
