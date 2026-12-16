import { describe, expect, it } from 'vitest';
import { OrbitCamera, viewProjection } from './camera';
import { VERT } from './shaders/main';
import { GROUND } from './stageGround';
import { OVER_FLOOR_BIAS } from './vertices';

describe('mirror pass depth bias', () => {
  it('the vertex shader pushes a mirror image away by its bias instead of pulling it nearer', () => {
    expect(VERT).toContain('p.z += (uReflect.a > 0.0 ? -1.0 : 1.0) * float(bias) / 128.0;');
  });

  it('a foot mirrored under an opaque ground patch stays behind the patch near and far', () => {
    for (const distance of [1500, 3300, 7000, 14000]) {
      const cam = new OrbitCamera();
      cam.pitch = 1150;
      cam.distance = distance;
      cam.setFocus({ x: 1000, y: 0, z: 1000 });
      const view = cam.view(1280, 720);
      const vp = viewProjection(view);
      // Window depth as the vert shader computes it (reverse Z: larger = nearer, depthFunc GREATER).
      const depth = (p: readonly number[], bias: number): number => {
        const cz = vp[2]! * p[0]! + vp[6]! * p[1]! + vp[10]! * p[2]! + vp[14]!;
        const cw = vp[3]! * p[0]! + vp[7]! * p[1]! + vp[11]! * p[2]! + vp[15]!;
        return (cz + bias / 128) / cw;
      };
      const eye = [view.eyeX, view.eyeY, view.eyeZ];
      // Where the eye ray through p crosses the patch's floor (y = -lift; y grows down).
      const floorOnRay = (p: readonly number[]): number[] => {
        const t = (eye[1]! + GROUND.lift) / (eye[1]! - p[1]!);
        return eye.map((e, k) => e + (p[k]! - e) * t);
      };
      // A sole 1..40 units over the floor, mirrored to the same depth under it.
      for (const below of [1, 5, 20, 40]) {
        const p = [1000, below, 1000];
        const patch = depth(floorOnRay(p), 0);
        expect(depth(p, -OVER_FLOOR_BIAS)).toBeLessThan(patch);
        // Pulled nearer (the old rule) it beat the patch: shown through it under the feet.
        if (below === 1 && distance >= 3300) expect(depth(p, OVER_FLOOR_BIAS)).toBeGreaterThan(patch);
      }
    }
  });
});
