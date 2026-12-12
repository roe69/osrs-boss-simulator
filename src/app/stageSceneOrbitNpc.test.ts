import { describe, expect, it } from 'vitest';
import { CYCLES_PER_TICK } from '../shared';
import { orbitAt } from '../render/loot';
import { forcedPoint } from '../render/motion';
import { createScenePlayer, parseScene, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const C = CYCLES_PER_TICK;
const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'Pet' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
/** A size 4 boss facing south at 100,100: its centre is (102, 102). */
const BOSS: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 4, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };
const ORBIT = { around: 'boss', radius: 3, periodTicks: 36, phase: 0.25 };
const scene = (actor: Record<string, unknown> = {}): unknown => ({
  loop: 36,
  actors: [{ id: 'pet', npc: 5, at: [0, 0], orbit: ORBIT, scale: 64, ...actor }],
  items: [{ id: 'a', item: 4151, at: [0, 0], orbit: ORBIT }],
});
const error = (data: unknown): string => {
  const r = parseScene(data);
  return 'error' in r ? r.error : '';
};

describe('an npc that orbits', () => {
  it('parses, and refuses a player, a path, a beside, a move step or a bad orbit', () => {
    expect(parseScene(scene())).toHaveProperty('scene');
    expect(error(scene({ npc: undefined, player: [] }))).toMatch(/orbit is for an npc/);
    expect(error(scene({ path: [[0, 0], [1, 0]] }))).toMatch(/orbit is for an npc/);
    expect(error(scene({ orbit: { ...ORBIT, around: 'pet' } }))).toMatch(/around/);
    expect(error(scene({ orbit: { ...ORBIT, radius: 0 } }))).toMatch(/radius/);
    expect(error(scene({ orbit: { ...ORBIT, periodTicks: 1 } }))).toMatch(/periodTicks/);
    expect(error(scene({ orbit: { ...ORBIT, speed: 1 } }))).toMatch(/no speed/);
    expect(error(scene({ scale: 4 }))).toMatch(/scale/);
    const move = { ...(scene() as object), steps: [{ at: 1, actor: 'pet', move: { to: [1, 1] } }] };
    expect(error(move)).toMatch(/move/);
  });

  it('glides one tick of the circle an orbiting item follows, facing its way, drawn at its own scale', () => {
    const r = parseScene(scene()) as { scene: StageScene };
    const play = createScenePlayer(r.scene, BOSS, DEFS, 0);
    for (const t of [0, 7, 40]) {
      const f = play.frame(t);
      const pet = f.actors.find((a) => a.npcId === 5)!;
      expect(pet.scale).toBe(64);
      expect(pet.forceMove).toMatchObject({ startCycle: t * C, endCycle: (t + 1) * C, walk: true });
      const p = [0, 0], q = [0, 0];
      orbitAt(f.objs[0]!.orbit!, t * C, p);
      orbitAt(f.objs[0]!.orbit!, (t + 1) * C, q);
      // The npc's SW tile sits half its size (1) from its centre.
      expect(pet.forceMove!.from.x).toBeCloseTo(p[0]! - 0.5);
      expect(pet.forceMove!.from.y).toBeCloseTo(p[1]! - 0.5);
      expect(pet.forceMove!.to!.x).toBeCloseTo(q[0]! - 0.5);
      const mid = forcedPoint(pet, (t + 0.5) * C, 0, 0)!;
      expect(mid[0]).toBeCloseTo(((p[0]! + q[0]!) / 2) * 128);
      const dx = q[0]! - p[0]!, dy = q[1]! - p[1]!;
      expect(pet.orientation).toBe(Math.round((Math.atan2(-dx, -dy) * 1024) / Math.PI) & 2047);
      expect(pet.moveMode).toBe('teleport');
    }
  });

  it('turns the other way with a negative period', () => {
    const fwd = createScenePlayer((parseScene(scene()) as { scene: StageScene }).scene, BOSS, DEFS, 0).frame(3).actors.find((a) => a.npcId === 5)!;
    const back = createScenePlayer((parseScene(scene({ orbit: { ...ORBIT, periodTicks: -36 } })) as { scene: StageScene }).scene, BOSS, DEFS, 0).frame(3).actors.find((a) => a.npcId === 5)!;
    expect(fwd.orientation).not.toBe(back.orientation);
  });
});
