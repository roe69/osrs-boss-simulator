import { describe, expect, it } from 'vitest';
import { createScenePlayer, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = { obj: () => undefined, npc: (id) => ({ size: id === 9 ? 5 : 1, standSeq: 808, name: '' }), kits: [0, 10, 18, 26, 33, 36, 42], kitWearPos: [8, 11, 4, 6, 9, 7, 10] };
const SOUTH: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

/** Scenes of each kind of facing: an actor, the boss, a number, the way it steps, a hidden mark, beside the boss. */
const SCENES: Record<string, StageScene> = {
  'faces another actor': {
    loop: 8,
    actors: [{ id: 'a', player: [], at: [3, 2], face: 'b' }, { id: 'b', player: [], at: [-3, 2], face: 'a' }],
    steps: [],
  },
  'faces a big npc': {
    loop: 8,
    actors: [{ id: 'k', npc: 9, at: [0, 6], face: 0 }, { id: 'me', player: [], at: [2, 2], face: 'k' }],
    steps: [],
  },
  'faces the boss': { loop: 8, actors: [{ id: 'me', player: [], at: [3, 1], face: 'boss' }], steps: [] },
  'faces a number': { loop: 8, actors: [{ id: 'me', player: [], at: [1, 1], face: 1536 }], steps: [] },
  'faces its first step': {
    loop: 8,
    actors: [{ id: 'me', player: [], at: [0, 2] }],
    steps: [{ at: 0, actor: 'me', move: { to: [3, 2] } }, { at: 4, actor: 'me', move: { to: [0, 2] } }],
  },
  'steps later and faces its mover': {
    loop: 8,
    actors: [{ id: 'a', player: [], at: [0, 2], face: 'b' }, { id: 'b', player: [], at: [3, 2] }],
    steps: [{ at: 3, actor: 'b', move: { to: [3, 5] } }],
  },
  'faces a hidden mark': {
    loop: 8,
    actors: [{ id: 'mark', npc: 5, at: [-4, 3], hidden: true }, { id: 'me', player: [], at: [2, 2], face: 'mark' }],
    steps: [],
  },
  'stands beside the boss': { loop: 8, actors: [{ id: 'me', player: [], at: [0, 0], beside: 'boss' }], steps: [] },
};

describe('a scene actor faces the same way held, on its first played tick and before its faced actor is drawn', () => {
  for (const [name, scene] of Object.entries(SCENES)) {
    for (const orientation of [0, 512, 1024, 1536]) {
      it(`${name} (slot facing ${orientation})`, () => {
        const anchor = { ...SOUTH, orientation };
        const p = createScenePlayer(scene, anchor, DEFS, 10, true);
        const held = p.frame(10);
        p.begin(15);
        const first = p.frame(15);
        expect(first.actors).toHaveLength(held.actors.length);
        held.actors.forEach((h, i) => {
          const f = first.actors[i]!;
          expect(f.facing, `${f.key} faces the same actor`).toBe(h.facing);
          expect(f.orientation, `${f.key} orientation`).toBe(h.orientation);
        });
      });
    }
  }

  it('an actor facing another is aimed at it in its own orientation, not toward the viewer', () => {
    const p = createScenePlayer(SCENES['faces another actor']!, SOUTH, DEFS, 0);
    const [a, b] = p.frame(0).actors;
    // a stands to the viewer's right of b (scene x grows to the right, the viewer looks north): they face each other.
    expect(Math.abs(a!.orientation - b!.orientation)).toBe(1024);
    expect(a!.orientation).not.toBe(SOUTH.orientation);
    expect(b!.orientation).not.toBe(SOUTH.orientation);
    const k = createScenePlayer(SCENES['faces a big npc']!, SOUTH, DEFS, 0).frame(0).actors;
    // The player faces the big npc's middle (its SW tile is 2 tiles to the side of it), not its SW corner.
    expect(k[1]!.orientation).not.toBe(SOUTH.orientation);
  });
});
