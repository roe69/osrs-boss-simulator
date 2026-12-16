import { describe, expect, it } from 'vitest';
import { createScenePlayer, parseScene, scenePoint, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';
import { SCREEN_FLOATS, screenQuad } from '../render/screenDraw';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => undefined,
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const SOUTH: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

const TV: StageScene = {
  loop: 10,
  scale: 2,
  actors: [{ id: 'p0', player: [], at: [0, 2] }],
  screens: [{ id: 'tv', at: [0, -8], width: 6, height: 3.75, lift: 200, border: 6, image: '/img/screen.jpg' }],
  steps: [{ at: 4, hide: ['tv'] }, { at: 6, show: ['tv'] }],
};

describe('scene screens', () => {
  it('parses a screen and refuses bad ones', () => {
    expect(parseScene(TV)).toEqual({ scene: TV });
    const one = (s: Record<string, unknown>) => parseScene({ loop: 4, screens: [{ id: 's', at: [0, 0], width: 2, height: 1, image: '/a.png', ...s }] });
    expect('scene' in one({})).toBe(true);
    expect('scene' in one({ image: 'https://example.org/a.jpg' })).toBe(true);
    for (const bad of [
      { image: 'javascript:alert(1)' }, { image: '//evil.example/a.png' }, { image: 'a.png' }, { image: '/a b.png' }, { image: 7 },
      { width: 0 }, { height: 17 }, { at: [0, 99] }, { lift: -1 }, { border: 65 }, { id: 'boss' },
    ]) expect('error' in one(bad), JSON.stringify(bad)).toBe(true);
    expect('error' in parseScene({ loop: 4, screens: {} })).toBe(true);
    expect('error' in parseScene({ loop: 4, screens: Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, at: [0, 0], width: 1, height: 1, image: '/a.png' })) })).toBe(true);
    // A screen id is a prop: show / hide name it, another prop may not take it.
    expect('error' in parseScene({ ...TV, actors: [{ id: 'tv', player: [], at: [0, 0] }] })).toBe(true);
  });

  it('stands on its scene tile at the scene scale, hidden and shown by steps', () => {
    const play = createScenePlayer(TV, SOUTH, DEFS, 0);
    const f = play.frame(0);
    expect(f.screens).toHaveLength(1);
    const s = f.screens![0]!, p = scenePoint(SOUTH, [0, -8], 2);
    expect(s).toMatchObject({ x: p.x, y: p.y, plane: 0, width: 6 * 256, height: 3.75 * 256, lift: 400, border: 12, image: '/img/screen.jpg', scale: 128 });
    // The same object every tick (a fixed scene's carry keys on it).
    expect(play.frame(1).screens![0]).toBe(s);
    expect(play.frame(5).screens).toEqual([]);
    expect(play.frame(7).screens).toHaveLength(1);
    expect(createScenePlayer({ loop: 4 }, SOUTH, DEFS, 0).frame(0).screens).toBeUndefined();
  });

  it('builds a quad along the camera right, bottom at the lift, border as a share', () => {
    const out = new Float32Array(6 * SCREEN_FLOATS);
    const view = { x: 0, y: 0, plane: 0, width: 400, height: 200, lift: 50, border: 20, image: '/a.png', scale: 64 };
    expect(screenQuad(out, 0, view, 1000, -10, 2000, 1, 0)).toBe(6 * SCREEN_FLOATS);
    const v = (i: number) => Array.from(out.subarray(i * SCREEN_FLOATS, (i + 1) * SCREEN_FLOATS));
    // Half size: 200 x 100 units, bottom 25 above the ground (y down), the band 10 units = 0.05 / 0.1 of the quad.
    expect(v(0)).toEqual([900, -35, 2000, 0, 1, expect.closeTo(0.05, 6), expect.closeTo(0.1, 6)]);
    expect(v(2)).toEqual([1100, -135, 2000, 1, 0, expect.closeTo(0.05, 6), expect.closeTo(0.1, 6)]);
    expect(v(5)).toEqual([900, -135, 2000, 0, 0, expect.closeTo(0.05, 6), expect.closeTo(0.1, 6)]);
  });
});
