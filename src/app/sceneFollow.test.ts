import { describe, expect, it } from 'vitest';
import { followView, partsBox, type FitPart } from './ring';
import { FOLLOW, damp, followAt, followBlend, followStep } from './sceneFollow';
import { PLAYER_TOP, parseScene } from './stageScene';

const error = (data: unknown): string => {
  const r = parseScene(data);
  return 'error' in r ? r.error : '';
};
const two = { loop: 4, actors: [{ id: 'a', player: [], at: [0, 0] }, { id: 'b', npc: 1, at: [2, -4] }] };
const stage = { x: 0, y: 0, w: 1280, h: 720 };
const body = (x: number, z: number, radius = 64, top = PLAYER_TOP): FitPart => ({ x, z, radius, top, actor: true });
const shown = (parts: FitPart[], v: ReturnType<typeof followView>, w = stage.w, h = stage.h) =>
  partsBox(parts.map((p) => ({ ...p, x: p.x - v.x, z: p.z - v.z })), v.pitch, v.distance, w, h);

describe('scene follow', () => {
  it('takes scene actor ids with an optional margin and size', () => {
    expect(error({ ...two, follow: { actors: ['a', 'b'] } })).toBe('');
    expect(error({ ...two, follow: { actors: ['a'], margin: 0.2, size: [0.1, 0.6] } })).toBe('');
    expect(error({ ...two, follow: { actors: ['boss'] } })).toMatch(/^follow: actors/);
    expect(error({ ...two, follow: { actors: ['c'] } })).toMatch(/^follow: actors/);
    expect(error({ ...two, follow: { actors: [] } })).toMatch(/^follow: actors/);
    expect(error({ ...two, follow: { actors: ['a'], margin: 0.5 } })).toBe('follow: margin is 0..0.4');
    expect(error({ ...two, follow: { actors: ['a'], size: [0.6, 0.2] } })).toMatch(/^follow: size/);
    expect(error({ ...two, follow: { actors: ['a'], zoom: 1 } })).toMatch(/^follow: \{/);
    expect(error({ ...two, follow: { actors: ['a'], marks: 2 } })).toBe('');
    expect(error({ ...two, follow: { actors: ['a'], marks: 9 } })).toBe('follow: marks is 0..8 tiles');
    expect(error({ ...two, fixed: true, follow: { actors: ['a'] } })).toBe('follow: not for a fixed scene');
  });

  it('centres the pair across and keeps their bodies inside the margin', () => {
    const parts = [body(-300, 200), body(500, -900, 128, 330)];
    const v = followView(parts, 900, stage, stage.w, stage.h, 0.12, [0.05, 0.9]);
    expect(v.x).toBeCloseTo((-364 + 628) / 2);
    const b = shown(parts, v);
    expect(b.x + v.shiftX).toBeGreaterThanOrEqual(-1);
    expect(b.x + b.w + v.shiftX).toBeLessThanOrEqual(stage.w + 1);
    expect(b.y + v.shiftY).toBeGreaterThanOrEqual(0.12 * stage.h - 2);
    expect(b.y + b.h + v.shiftY).toBeLessThanOrEqual(0.88 * stage.h + 2);
    // One of the margins is reached (the nearest fit), and the box is centred up and down.
    expect(Math.max(b.w / stage.w, b.h / stage.h)).toBeGreaterThan(0.74);
    expect(b.y + v.shiftY + b.h / 2).toBeCloseTo(stage.h / 2, 0);
    expect(b.x + v.shiftX + b.w / 2).toBeCloseTo(stage.w / 2, 0);
  });

  it('never comes closer than the largest size, and goes past the smallest only to fit', () => {
    // A body's height is its axis, feet to top.
    const height = (p: FitPart, v: ReturnType<typeof followView>) => shown([{ ...p, radius: 0.5 }], v).h / stage.h;
    const one = [body(0, 0)];
    const near = followView(one, 900, stage, stage.w, stage.h, 0.1, [0.2, 0.4]);
    expect(height(one[0]!, near)).toBeCloseTo(0.4, 2);
    // Far apart: the fit with the margin wants it smaller than 0.3, so it stops at 0.3 while they fit with none.
    const apart = [body(-400, 0), body(400, 0)];
    const tall = (v: ReturnType<typeof followView>) => Math.max(...apart.map((p) => height(p, v)));
    const capped = followView(apart, 900, stage, stage.w, stage.h, 0.2, [0.3, 0.9]);
    expect(tall(capped)).toBeCloseTo(0.3, 1);
    expect(shown(apart, capped).w).toBeLessThanOrEqual(stage.w + 1);
    // Further apart than fits even with no margin: it goes further, keeping them in.
    const wide = [body(-3000, 0), body(3000, 0)];
    const out = followView(wide, 900, stage, stage.w, stage.h, 0.2, [0.3, 0.9]);
    expect(shown(wide, out).w).toBeLessThanOrEqual(stage.w + 1);
    expect(shown(wide, out).w).toBeGreaterThan(stage.w * 0.95);
  });

  it('an actor standing still on every tick of the window frames as once', () => {
    const parts = [body(-300, 200), body(500, -900, 128, 330)];
    const many = [...parts, ...parts, ...parts, ...parts, ...parts];
    expect(followView(many, 900, stage, stage.w, stage.h, 0.12, FOLLOW.size)).toEqual(followView(parts, 900, stage, stage.w, stage.h, 0.12, FOLLOW.size));
  });

  it('a short wide band frames the pair by its height', () => {
    const parts = [body(0, 300), body(100, -800, 128, 330)];
    const band = { x: 0, y: 0, w: 463, h: 176 };
    const v = followView(parts, 900, band, band.w, band.h, 0.08, FOLLOW.size);
    const b = shown(parts, v, band.w, band.h);
    expect(b.y + v.shiftY).toBeGreaterThanOrEqual(0.08 * band.h - 2);
    expect(b.y + b.h + v.shiftY).toBeLessThanOrEqual(0.92 * band.h + 2);
  });

  it('eases critically damped: no overshoot, settles, and holds a target it stands on', () => {
    let x = 0, v = 0, top = 0;
    for (let i = 0; i < 300; i++) {
      [x, v] = damp(x, v, 10, 3, 1 / 60);
      top = Math.max(top, x);
    }
    expect(top).toBeLessThanOrEqual(10);
    expect(x).toBeCloseTo(10, 3);
    const t = { x: 5, z: -3, distance: 2000, shiftX: 4, shiftY: -6 };
    const s = followAt(t);
    followStep(s, t, 0.1);
    expect([s.x, s.z, Math.exp(s.logD), s.shiftX, s.shiftY]).toEqual([5, -3, expect.closeTo(2000, 6), 4, -6]);
  });

  it('a target that jumps a tile moves the camera smoothly, never in one frame', () => {
    const a = { x: 0, z: 0, distance: 2000, shiftX: 0, shiftY: 0 }, b = { ...a, x: 128 };
    const s = followAt(a);
    let last = 0, most = 0;
    for (let i = 0; i < 120; i++) {
      followStep(s, b, 1 / 60);
      most = Math.max(most, s.x - last);
      last = s.x;
    }
    expect(most).toBeLessThan(128 * 0.05);
    expect(s.x).toBeGreaterThan(120);
  });

  it('a target blended over the tick toward the next framing gives the camera no kick at the tick', () => {
    const a = { x: 0, z: 0, distance: 1000, shiftX: 0, shiftY: 0 }, b = { x: 64, z: -32, distance: 4000, shiftX: 10, shiftY: -10 };
    expect(followBlend(a, b, 0)).toEqual({ ...a, distance: expect.closeTo(1000, 6) });
    expect(followBlend(a, b, 1)).toEqual({ ...b, distance: expect.closeTo(4000, 6) });
    expect(followBlend(a, b, 0.5)).toEqual({ x: 32, z: -16, distance: expect.closeTo(2000, 6), shiftX: 5, shiftY: -5 });
    expect(followBlend(a, b, 2).x).toBe(64);
    // A walk of a tile a tick, framed once a tick: the camera's acceleration jumps at each tick boundary when the
    // target steps there (a kick at the tick rate), and not when it is blended over the tick.
    const kick = (blend: boolean): number => {
      const s = followAt(a);
      let last = 0, lastV = 0, lastA = 0, atTick = 0, between = 0;
      for (let f = 0; f < 360; f++) {
        const tick = Math.floor(f / 36), k = (f % 36) / 36;
        const at = (t: number) => ({ ...a, x: t * 128 });
        followStep(s, blend ? followBlend(at(tick), at(tick + 1), k) : at(tick), 1 / 60);
        const v = s.x - last, acc = v - lastV, jerk = Math.abs(acc - lastA);
        last = s.x, lastV = v, lastA = acc;
        if (f < 120) continue;
        // A frame difference spans two frames: the jump shows on the tick's first two.
        if (f % 36 < 2) atTick = Math.max(atTick, jerk);
        else between = Math.max(between, jerk);
      }
      return atTick / between;
    };
    expect(kick(false)).toBeGreaterThan(5);
    expect(kick(true)).toBeLessThan(1.5);
  });
});
