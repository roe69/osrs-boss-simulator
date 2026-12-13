import { describe, expect, it } from 'vitest';
import { CYCLES_PER_TICK } from '../shared';
import { cameraProgress, crowdLayout, seeded, type SceneCrowd } from './stageCrowd';
import { createScenePlayer, parseScene, sceneManifest, sceneProps, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const C = CYCLES_PER_TICK;
const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'Dummy' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const ANCHOR: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 1, orientation: 0, key: 'n0', attackSeq: -1, scale: 1 };

const crowd: SceneCrowd = {
  count: 200, seed: 5, area: [-10, -8, 10, 6], looks: [{ player: [] }, { player: [], look: { skin: 3, hair: 4 } }, { player: [] }], emotes: [862, 865],
};
const scene = (extra: Record<string, unknown> = {}): StageScene => ({ loop: 12, actors: [{ id: 'me', player: [], at: [0, 9] }], crowd, ...extra }) as StageScene;
const error = (data: unknown): string => {
  const r = parseScene(data);
  return 'error' in r ? r.error : '';
};

describe('scene crowd: parsing', () => {
  it('takes a crowd and a camera move', () => {
    const s = scene({
      crowd: { ...crowd, avoid: [[0, 0, 2, 2]], period: 10, wave: { from: [0, 9], ticksPerTile: 0.2 }, face: [0, 20] },
      camera: { from: [[-5, 9], [5, 9]], to: [[-21, -18], [21, 15]], start: 3, ticks: 8 },
    });
    expect(parseScene(s)).toHaveProperty('scene');
  });

  it('refuses a bad crowd', () => {
    expect(error(scene({ crowd: { ...crowd, count: 0 } }))).toMatch(/count/);
    expect(error(scene({ crowd: { ...crowd, count: 1501 } }))).toMatch(/count/);
    expect(error(scene({ crowd: { ...crowd, area: [-60, 0, 0, 0] } }))).toMatch(/area/);
    expect(error(scene({ crowd: { ...crowd, area: [5, 0, 0, 0] } }))).toMatch(/area/);
    expect(error(scene({ crowd: { ...crowd, avoid: [[0, 0, -1, 0]] } }))).toMatch(/avoid/);
    expect(error(scene({ crowd: { ...crowd, looks: [] } }))).toMatch(/looks/);
    expect(error(scene({ crowd: { ...crowd, looks: [{ look: { skin: 99 } }] } }))).toMatch(/crowd.looks\[0\].*skin/);
    expect(error(scene({ crowd: { ...crowd, emotes: [] } }))).toMatch(/emotes/);
    expect(error(scene({ crowd: { ...crowd, period: 1 } }))).toMatch(/period/);
    expect(error(scene({ crowd: { ...crowd, wave: { from: [0, 0], ticksPerTile: 9 } } }))).toMatch(/ticksPerTile/);
    expect(error(scene({ crowd: { ...crowd, face: 'boss' } }))).toMatch(/face/);
    expect(error(scene({ crowd: { ...crowd, extra: 1 } }))).toMatch(/no extra/);
    expect(error(scene({ fixed: true }))).toMatch(/fixed/);
  });

  it('takes rest and grow, and grow needs a camera', () => {
    const cam = { from: [[-5, 9], [5, 9]], to: [[-21, -18], [21, 15]], start: 3, ticks: 8 };
    expect(parseScene(scene({ crowd: { ...crowd, rest: 0.5, grow: true }, camera: cam }))).toHaveProperty('scene');
    expect(error(scene({ crowd: { ...crowd, grow: true } }))).toMatch(/grow needs a camera/);
    expect(error(scene({ crowd: { ...crowd, rest: 1 }, camera: cam }))).toMatch(/rest/);
    expect(error(scene({ crowd: { ...crowd, grow: 1 }, camera: cam }))).toMatch(/grow/);
    expect(error(scene({ crowd: { ...crowd, looks: Array.from({ length: 33 }, () => ({})) } }))).toMatch(/looks/);
  });

  it('refuses a bad camera', () => {
    expect(error(scene({ camera: { from: [[0, 0]], to: [[1, 1]] } }))).toMatch(/ticks/);
    expect(error(scene({ camera: { from: [], to: [[1, 1]], ticks: 4 } }))).toMatch(/from/);
    expect(error(scene({ camera: { from: [[0, 99]], to: [[1, 1]], ticks: 4 } }))).toMatch(/from/);
    expect(error(scene({ camera: { from: [[0, 0]], to: [[1, 1]], ticks: 4, speed: 2 } }))).toMatch(/camera/);
  });
});

describe('scene crowd: layout', () => {
  it('stands the count on distinct tiles of the area, deterministic by seed', () => {
    const a = crowdLayout(crowd), b = crowdLayout(crowd);
    expect(a).toHaveLength(200);
    expect(b).toEqual(a);
    const tiles = new Set(a.map((p) => p.at.join(',')));
    expect(tiles.size).toBe(200);
    // One player a tile, each in the middle of its own.
    expect(a.every((p) => p.dx === 0 && p.dy === 0)).toBe(true);
    for (const p of a) {
      expect(p.at[0]).toBeGreaterThanOrEqual(-10);
      expect(p.at[0]).toBeLessThanOrEqual(10);
      expect(p.at[1]).toBeGreaterThanOrEqual(-8);
      expect(p.at[1]).toBeLessThanOrEqual(6);
    }
    expect(crowdLayout({ ...crowd, seed: 6 }).map((p) => p.at.join())).not.toEqual(a.map((p) => p.at.join()));
  });

  it('is capped by the free tiles, leaves avoid rectangles, actor tiles and tiles beside locs empty', () => {
    const all = crowdLayout({ ...crowd, count: 1500 });
    expect(all).toHaveLength(21 * 15);
    const some = crowdLayout({ ...crowd, count: 1500, avoid: [[-10, -8, 10, 0]] }, [[0, 3]], undefined, [[5, 4]]);
    for (const p of some) {
      expect(p.at[1]).toBeGreaterThan(0);
      expect(p.at.join()).not.toBe('0,3');
      expect(Math.max(Math.abs(p.at[0] - 5), Math.abs(p.at[1] - 4))).toBeGreaterThan(1);
    }
    // An actor's neighbours are taken: a player standing in the crowd has no hole round him.
    expect(some.some((p) => p.at.join() === '1,3')).toBe(true);
    expect(some).toHaveLength(21 * 6 - 1 - 9);
  });

  it('dense gathers the crowd round a tile: packed there, thinner outward, nobody past the oval', () => {
    const c: SceneCrowd = { ...crowd, count: 150, area: [-10, -8, 10, 6], dense: [0, 6] };
    const a = crowdLayout(c);
    expect(a).toHaveLength(150);
    expect(crowdLayout(c)).toEqual(a);
    expect(new Set(a.map((p) => p.at.join(','))).size).toBe(150);
    const far = (p: { at: readonly [number, number] }) => Math.hypot(p.at[0] / 10, (p.at[1] - 6) / 14);
    expect(Math.max(...a.map(far))).toBeLessThan(1);
    // Half the reach is a quarter of the tiles: an even spread would put under 40 of the 150 there.
    expect(a.filter((p) => far(p) < 0.5).length).toBeGreaterThan(50);
    expect(error(scene({ crowd: { ...crowd, dense: [0, 99] } }))).toMatch(/dense/);
  });

  it('dense leaves no hole inside the crowd: every free tile nearer than its ragged rim is taken', () => {
    const c: SceneCrowd = { ...crowd, count: 150, area: [-10, -8, 10, 6], dense: [0, 6], avoid: [[2, 2, 2, 2]] };
    const a = crowdLayout(c, [[0, 6]]);
    const far = (x: number, y: number) => Math.hypot(x / 10, y <= 6 ? (y - 6) / 14 : 0);
    const rim = Math.max(...a.map((p) => far(p.at[0], p.at[1])));
    const held = new Set(a.map((p) => p.at.join()));
    for (let y = -8; y <= 6; y++) for (let x = -10; x <= 10; x++) {
      const free = !(x === 2 && y === 2) && !(x === 0 && y === 6);
      if (free && far(x, y) < rim - 0.1) expect(held.has(`${x},${y}`)).toBe(true);
    }
    expect(held.has('2,2')).toBe(false);
    expect(held.has('0,6')).toBe(false);
  });

  it('takes live 0..1', () => {
    expect(parseScene(scene({ crowd: { ...crowd, live: 0.25 } }))).toHaveProperty('scene');
    expect(error(scene({ crowd: { ...crowd, live: 2 } }))).toMatch(/live/);
  });

  it('deals the looks round the deck and spreads the first emotes over all of them', () => {
    const l = crowdLayout(crowd);
    for (const [i, p] of l.entries()) expect(p.look).toBe(i % 3);
    const seen = new Set(l.map((p) => p.emote));
    expect([...seen].sort()).toEqual([0, 1]);
  });

  it('a wave starts each round later the farther from its tile, a plain crowd at random through a few', () => {
    const w = crowdLayout({ ...crowd, wave: { from: [0, 6], ticksPerTile: 0.5 } });
    for (const p of w) {
      const d = Math.hypot(p.at[0], p.at[1] - 6) * 0.5;
      expect(p.delay).toBeGreaterThanOrEqual(d);
      expect(p.delay).toBeLessThan(d + 0.5);
    }
    const r = crowdLayout({ ...crowd, period: 10 });
    for (const p of r) {
      expect(p.delay).toBeGreaterThanOrEqual(0);
      expect(p.delay).toBeLessThan(40);
    }
  });

  it('every player has its own speed, and a grown crowd is ordered nearest first', () => {
    const l = crowdLayout(crowd);
    const rates = new Set(l.map((p) => p.rate.toFixed(3)));
    expect(rates.size).toBeGreaterThan(100);
    for (const p of l) {
      expect(p.rate).toBeGreaterThanOrEqual(0.8);
      expect(p.rate).toBeLessThanOrEqual(1.25);
    }
    const near = crowdLayout({ ...crowd, grow: true }, [], [0, 6]);
    const d = (i: number): number => Math.hypot(near[i]!.at[0], near[i]!.at[1] - 6);
    const avg = (a: number, b: number): number => near.slice(a, b).reduce((n, _, i) => n + d(a + i), 0) / (b - a);
    expect(avg(0, 20)).toBeLessThan(avg(180, 200));
    expect(near).toHaveLength(200);
  });

  it('seeded draws 0..1', () => {
    const r = seeded(1);
    for (let i = 0; i < 100; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('scene crowd: the view and the camera', () => {
  it('the player builds one crowd view with world tiles, facings and phases, the same object every tick', () => {
    const p = createScenePlayer(scene({ crowd: { ...crowd, wave: { from: [0, 9], ticksPerTile: 0.2 } } }), ANCHOR, DEFS, 10);
    const f = p.frame(10);
    expect(f.crowd).not.toBeNull();
    expect(p.frame(11).crowd).toBe(f.crowd);
    const c = f.crowd!;
    expect(c.count).toBe(200);
    expect(c.looks).toHaveLength(3);
    expect(c.emotes).toEqual([862, 865]);
    expect(c.period).toBe(8 * C);
    expect(c.start).toBe(10 * C);
    expect(c.scale).toBe(128);
    for (let i = 0; i < c.count; i++) {
      expect(c.phase[i]).toBeGreaterThanOrEqual(0);
      // Facing the viewer (a south facing slot) within a small turn.
      const o = c.orientation[i]!;
      expect(Math.min(o, 2048 - o)).toBeLessThanOrEqual(70);
    }
    // Scene y toward the viewer is toward the south, so a larger y is a smaller world y.
    const far = crowdLayout({ ...crowd, wave: { from: [0, 9], ticksPerTile: 0.2 } })[0]!;
    expect(far).toBeDefined();
    expect(Math.min(...c.y)).toBeGreaterThan(100 - 20);
  });

  it('a growing crowd carries the camera move as its reveal window, and each player a rate', () => {
    const cam = { from: [[-5, 9], [5, 9]], to: [[-21, -18], [21, 15]], start: 3, ticks: 8 };
    const c = createScenePlayer(scene({ crowd: { ...crowd, grow: true, rest: 0.25 }, camera: cam }), ANCHOR, DEFS, 10).frame(10).crowd!;
    expect(c.grow).toEqual({ from: (10 + 3) * C, cycles: 8 * C });
    expect(c.rest).toBe(64);
    expect(c.rate).toHaveLength(c.count);
    expect(Math.min(...c.rate)).toBeGreaterThanOrEqual(0.8);
    expect(createScenePlayer(scene(), ANCHOR, DEFS, 10).frame(10).crowd!.grow).toBeUndefined();
  });

  it('a scene without a crowd has none; the manifest asks for its items and emotes', () => {
    expect(createScenePlayer(({ loop: 4 } as unknown) as StageScene, ANCHOR, DEFS, 0).frame(0).crowd).toBeNull();
    const m = sceneManifest(scene({ crowd: { ...crowd, looks: [{ player: [1050, 4151], look: { skin: 2 } }] } }), []);
    expect(m.objs).toEqual(expect.arrayContaining([1050, 4151]));
    expect(m.seqs).toEqual(expect.arrayContaining([862, 865]));
    expect(m.kits!.length).toBeGreaterThan(10);
  });

  it('the camera pulls from its first tick eased, holding the end', () => {
    const cam = { from: [[0, 0]], to: [[1, 1]], ticks: 8, start: 3 } as const;
    expect(cameraProgress(cam, 0)).toBe(0);
    expect(cameraProgress(cam, 3)).toBe(0);
    expect(cameraProgress(cam, 7)).toBeCloseTo(0.5, 5);
    expect(cameraProgress(cam, 11)).toBe(1);
    expect(cameraProgress(cam, 500)).toBe(1);
    let last = 0;
    for (let t = 3; t <= 11; t += 0.5) {
      const p = cameraProgress(cam, t);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
  });

  it('the fit covers the crowd area', () => {
    const props = sceneProps(scene(), 1, 1);
    const xs = props.map((p) => p.x);
    expect(Math.min(...xs)).toBeLessThan(-9 * 128);
    expect(Math.max(...xs)).toBeGreaterThan(9 * 128);
  });
});
