import { describe, expect, it } from 'vitest';
import { projectileAt, type ProjectileFlight } from './projectile';

// Jad magic 448 (render.md 10.5): start 2, end 2 + 8*dist, heights 512 / 124, angle 16; 4 tiles south.
const jad: ProjectileFlight = {
  sx: 0, sy: 0, sz: 0, tx: 0, ty: 0, tz: -512,
  startHeight: 512, endHeight: 124, slope: 16, progress: 0, startCycle: 2, endCycle: 34,
};

describe('projectileAt', () => {
  it('is hidden before start and from end', () => {
    expect(projectileAt(jad, 1.9)).toBeNull();
    expect(projectileAt(jad, 34)).toBeNull();
  });

  it('starts at startHeight over the source and ends at endHeight over the target', () => {
    const a = projectileAt(jad, 2)!;
    expect([a.x, a.y, a.z]).toEqual([0, -512, 0]);
    const b = projectileAt(jad, 33.999)!;
    expect(b.z).toBeCloseTo(-512, 0);
    expect(b.y).toBeCloseTo(-124, 0);
  });

  it('moves linearly in x/z and heads south (orientation 0)', () => {
    const m = projectileAt(jad, 18)!;
    expect(m.z).toBeCloseTo(-256, 6);
    expect(m.yaw).toBe(0);
  });

  it('climbs first with a positive slope (arc above the straight line)', () => {
    const p = projectileAt(jad, 3)!;
    expect(p.pitch).toBeGreaterThan(0);
    const mid = projectileAt(jad, 18)!;
    expect(mid.y).toBeLessThan(-(512 + 124) / 2);
  });

  it('progress moves the start point toward the target', () => {
    const p = projectileAt({ ...jad, progress: 128 }, 2)!;
    expect(p.z).toBe(-128);
  });

  it('re-aims at a moving target (pure function of the current target point)', () => {
    const p = projectileAt({ ...jad, tx: 512, tz: 0 }, 18)!;
    expect(p.x).toBeCloseTo(256, 6);
    expect(p.yaw).toBe(1536);
  });

  it('heads along source to target on every side (the client: atan2(dx, dz) + a half turn)', () => {
    const at = (tx: number, tz: number) => projectileAt({ ...jad, tx, tz }, 18)!.yaw;
    // 0 south, 512 west, 1024 north, 1536 east; a diagonal lies halfway between two of them.
    expect([at(0, -512), at(-512, 0), at(0, 512), at(512, 0)]).toEqual([0, 512, 1024, 1536]);
    expect([at(-512, -512), at(-512, 512), at(512, 512), at(512, -512)]).toEqual([256, 768, 1280, 1792]);
  });
});
