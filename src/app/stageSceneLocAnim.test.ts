import { describe, expect, it } from 'vitest';
import { CYCLES_PER_TICK } from '../shared';
import { createScenePlayer, parseScene, sceneManifest, sceneProps, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => undefined,
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const SOUTH: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

/** A statue that winds up for a tick, fires for three and rests for four, over and over. */
const STATUE: StageScene = {
  loop: 16,
  locs: [
    { id: 'statue', loc: 38409, at: [1, 0], anims: [{ seq: 8657, ticks: 1 }, { seq: 8658, ticks: 3 }, { seq: 8655, ticks: 4 }] },
    { id: 'late', loc: 38409, at: [-1, 0], anims: [{ seq: 8657, ticks: 1 }, { seq: 8655, ticks: 7 }], animStart: 2 },
    { id: 'plain', loc: 26185, at: [0, 2] },
  ],
};

describe('scene loc anims', () => {
  it('parses a cycle and refuses a bad one', () => {
    expect(parseScene(STATUE)).toEqual({ scene: STATUE });
    expect('error' in parseScene({ loop: 8, locs: [{ id: 'a', loc: 1, at: [0, 0], anims: [] }] })).toBe(true);
    expect('error' in parseScene({ loop: 8, locs: [{ id: 'a', loc: 1, at: [0, 0], anims: [{ seq: 5, ticks: 0 }] }] })).toBe(true);
    expect('error' in parseScene({ loop: 8, locs: [{ id: 'a', loc: 1, at: [0, 0], animStart: 2 }] })).toBe(true);
  });

  it('loads every seq of a cycle', () => {
    expect(sceneManifest(STATUE, DEFS.kits).seqs).toEqual(expect.arrayContaining([8655, 8657, 8658]));
  });

  it('sends the seq of the tick afresh every tick and repeats the cycle through the loop and past it', () => {
    const p = createScenePlayer(STATUE, SOUTH, DEFS, 40);
    const at = (tick: number): (number | null)[] => p.frame(40 + tick).locs.map((l) => l.seq?.seqId ?? null);
    const statue = (tick: number): number | null => at(tick)[0]!;
    expect([0, 1, 2, 3, 4, 7, 8, 9, 12, 16, 17, 20].map(statue)).toEqual([8657, 8658, 8658, 8658, 8655, 8655, 8657, 8658, 8655, 8657, 8658, 8655]);
    // The second starts its cycle on tick 2; a loc with no cycle keeps its def's own anim (no seq).
    expect([0, 1, 2, 3, 10].map((t) => at(t)[1])).toEqual([8655, 8655, 8657, 8655, 8657]);
    expect(at(5)[2]).toBeNull();
    for (const t of [1, 2, 3]) expect(p.frame(40 + t).locs[0]!.seq!.startCycle).toBe((40 + t) * CYCLES_PER_TICK);
  });

  it('a -1 entry is the loc at rest: no seq those ticks, none asked of the cache', () => {
    const cannon: StageScene = { loop: 8, locs: [{ id: 'c', loc: 41238, at: [0, 0], anims: [{ seq: 8871, ticks: 1 }, { seq: -1, ticks: 1 }] }] };
    expect('scene' in parseScene(cannon)).toBe(true);
    expect(sceneManifest(cannon, DEFS.kits).seqs).not.toContain(-1);
    const p = createScenePlayer(cannon, SOUTH, DEFS, 0);
    expect([0, 1, 2, 3].map((t) => p.frame(t).locs[0]!.seq?.seqId ?? null)).toEqual([8871, null, 8871, null]);
  });

  it('a shape 22 loc is drawn as ground decoration; fit false leaves it out of the camera fit', () => {
    const floor: StageScene = { loop: 4, locs: [{ id: 'w', loc: 36047, at: [6, 0], shape: 22, fit: false }, { id: 'o', loc: 26185, at: [0, 2] }] };
    expect('scene' in parseScene(floor)).toBe(true);
    expect('error' in parseScene({ loop: 4, locs: [{ id: 'a', loc: 1, at: [0, 0], shape: 11 }] })).toBe(true);
    expect('error' in parseScene({ loop: 4, locs: [{ id: 'a', loc: 1, at: [0, 0], fit: 0 }] })).toBe(true);
    const p = createScenePlayer(floor, SOUTH, DEFS, 0);
    expect(p.frame(0).locs.map((l) => l.shape)).toEqual([22, 10]);
    // Its rotation turns with the slot: a west-facing slot (512) turns rotation 0 a quarter.
    expect(createScenePlayer(floor, { ...SOUTH, orientation: 512 }, DEFS, 0).frame(0).locs.map((l) => l.rotation)).toEqual([1, 1]);
    expect(p.frame(0).locs.map((l) => l.rotation)).toEqual([0, 0]);
    expect(sceneProps(floor, 3, 1)).toEqual(sceneProps({ ...floor, locs: floor.locs!.slice(1) }, 3, 1));
  });

  it('a once entry is sent on its first tick only; arena locs cycle the same way, by loc id', () => {
    const vents: StageScene = {
      loop: 16,
      arenaLocs: [{ loc: 34568, anims: [{ seq: 8279, ticks: 5, once: true }, { seq: 8280, ticks: 3, once: true }], animStart: 2 }],
      locs: [{ id: 'v', loc: 34569, at: [2, 0], anims: [{ seq: 8279, ticks: 5, once: true }, { seq: -1, ticks: 3 }] }],
    };
    expect(parseScene(vents)).toEqual({ scene: vents });
    expect('error' in parseScene({ loop: 8, arenaLocs: [{ loc: 1 }] })).toBe(true);
    expect('error' in parseScene({ loop: 8, arenaLocs: [{ loc: 1, anims: [{ seq: 5, ticks: 1, once: 1 }] }] })).toBe(true);
    expect(sceneManifest(vents, DEFS.kits).seqs).toEqual(expect.arrayContaining([8279, 8280]));
    const p = createScenePlayer(vents, SOUTH, DEFS, 0);
    const C = CYCLES_PER_TICK;
    // The scene's own loc: the erupt seq keeps its tick-0 start through its five ticks, then rests.
    expect([0, 1, 4].map((t) => p.frame(t).locs[0]!.seq?.startCycle)).toEqual([0, 0, 0]);
    expect(p.frame(5).locs[0]!.seq).toBeNull();
    expect(p.frame(8).locs[0]!.seq).toEqual({ seqId: 8279, startCycle: 8 * C });
    // The arena's: started on tick 2, the off seq on tick 7; none in a frame of a scene with its own ground.
    expect([2, 6].map((t) => p.frame(t).arenaLocs)).toEqual([[{ id: 34568, seq: { seqId: 8279, startCycle: 2 * C } }], [{ id: 34568, seq: { seqId: 8279, startCycle: 2 * C } }]]);
    expect(p.frame(9).arenaLocs).toEqual([{ id: 34568, seq: { seqId: 8280, startCycle: 7 * C } }]);
    const placed = createScenePlayer({ ...vents, ground: { from: [100, 100, 0], size: [4, 4] } }, SOUTH, DEFS, 0);
    expect(placed.frame(2).arenaLocs).toBeUndefined();
  });
});
