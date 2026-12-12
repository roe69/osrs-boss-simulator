import { describe, expect, it } from 'vitest';
import { SCENE_LIMITS, createScenePlayer, parseScene, sceneProps, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => undefined,
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const SOUTH: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

/** A walker who lights a fire at tick 2, leaves at tick 6, the fire turns to ash at 10 and the ash goes at 14. */
const ONCE: StageScene = {
  loop: 20,
  once: true,
  frame: [[-3, 0], [3, 0]],
  actors: [{ id: 'me', player: [], at: [0, 0] }],
  locs: [{ id: 'fire', loc: 26185, at: [0, 0], hidden: true }],
  items: [{ id: 'ash', item: 592, at: [0, 0], hidden: true, flat: true }],
  steps: [
    { at: 2, show: ['fire'] },
    { at: 6, hide: ['me'] },
    { at: 10, hide: ['fire'], show: ['ash'] },
    { at: 14, hide: ['ash'] },
  ],
};

describe('once scenes', () => {
  it('parses once, a long loop, a late start and a frame', () => {
    expect(parseScene(ONCE)).toEqual({ scene: ONCE });
    expect('scene' in parseScene({ loop: SCENE_LIMITS.once, once: true, start: 99999 })).toBe(true);
    expect('error' in parseScene({ loop: SCENE_LIMITS.once + 1, once: true })).toBe(true);
    expect('error' in parseScene({ loop: SCENE_LIMITS.loop + 1 })).toBe(true);
    expect('error' in parseScene({ loop: 4, start: 4 })).toBe(true);
    expect('error' in parseScene({ loop: 4, once: 1 })).toBe(true);
    expect('error' in parseScene({ loop: 4, frame: [] })).toBe(true);
    expect('error' in parseScene({ loop: 4, frame: [[SCENE_LIMITS.reach + 1, 0]] })).toBe(true);
  });

  it('plays through, then holds the last tick instead of restarting', () => {
    const play = createScenePlayer(ONCE, SOUTH, DEFS, 100);
    const at = (t: number) => {
      const f = play.frame(100 + t);
      return { me: f.actors.length, fire: f.locs.length, ash: f.objs.length };
    };
    expect(at(0)).toEqual({ me: 1, fire: 0, ash: 0 });
    expect(at(3)).toEqual({ me: 1, fire: 1, ash: 0 });
    expect(at(7)).toEqual({ me: 0, fire: 1, ash: 0 });
    expect(at(11)).toEqual({ me: 0, fire: 0, ash: 1 });
    expect(at(15)).toEqual({ me: 0, fire: 0, ash: 0 });
    // Past the end (20 ticks) and far past it: still the empty end, never tick 0 again.
    expect(at(25)).toEqual({ me: 0, fire: 0, ash: 0 });
    expect(at(400)).toEqual({ me: 0, fire: 0, ash: 0 });
  });

  it('resumes mid-way from start, and past the end from a late start', () => {
    const state = (start: number, t: number) => {
      const f = createScenePlayer({ ...ONCE, start }, SOUTH, DEFS, 100).frame(100 + t);
      return { me: f.actors.length, fire: f.locs.length, ash: f.objs.length };
    };
    expect(state(8, 0)).toEqual({ me: 0, fire: 1, ash: 0 });
    expect(state(8, 3)).toEqual({ me: 0, fire: 0, ash: 1 });
    expect(state(500, 0)).toEqual({ me: 0, fire: 0, ash: 0 });
  });

  it('keeps an actor out until its arrive tick, on the scene clock and not the loop', () => {
    const late: StageScene = { loop: 4, actors: [{ id: 'me', player: [], at: [0, 0] }, { id: 'mate', player: [], at: [1, 0], arrive: 6 }] };
    expect(parseScene(late)).toEqual({ scene: late });
    expect(parseScene({ ...late, actors: [{ id: 'me', player: [], at: [0, 0], arrive: -1 }] })).toHaveProperty('error');
    const play = createScenePlayer(late, SOUTH, DEFS, 100);
    const n = (t: number): number => play.frame(100 + t).actors.length;
    // Loops of 4 ticks pass before it comes in at 6; it then stays through every later loop.
    expect([0, 3, 5, 6, 8, 9, 40].map(n)).toEqual([1, 1, 1, 2, 2, 2, 2]);
  });

  it('frames the given tiles, not the walk', () => {
    const far: StageScene = { ...ONCE, actors: [{ id: 'me', player: [], at: [0, 0] }], steps: [{ at: 1, actor: 'me', move: { to: [12, 0], click: false } }] };
    expect(sceneProps(far, 3, 1)).toHaveLength(2);
    expect(Math.max(...sceneProps(far, 3, 1).map((p) => Math.abs(p.x)))).toBe(3 * 128);
    expect(Math.max(...sceneProps({ ...far, frame: undefined }, 3, 1).map((p) => Math.abs(p.x)))).toBeGreaterThan(3 * 128);
  });
});
