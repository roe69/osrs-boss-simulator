import { describe, expect, it } from 'vitest';
import { LOOT, MOTE, MOTE_FLOATS, RIM, beamTint, bobAt, dropAt, landedAt, moteField, orbitAt, rimHsl, smooth, tumbleAt } from './loot';

describe('tumble', () => {
  const m = new Array<number>(9).fill(0);
  const apply = (v: number[]): number[] => [0, 1, 2].map((r) => m[r * 3]! * v[0]! + m[r * 3 + 1]! * v[1]! + m[r * 3 + 2]! * v[2]!);

  it('is the identity at cycle 0 and whole again after 2048 / speed cycles', () => {
    tumbleAt({ x: 0, y: 1, z: 0, speed: 16 }, 0, m);
    expect(m).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    tumbleAt({ x: 0, y: 1, z: 0, speed: 16 }, 128, m);
    expect(m[0]).toBeCloseTo(1);
    expect(m[2]).toBeCloseTo(0);
  });

  it('turns a quarter about its axis, keeps the axis and lengths fixed', () => {
    tumbleAt({ x: 0, y: 0, z: 1, speed: 8 }, 64, m);
    const q = apply([1, 0, 0]);
    expect(q[0]).toBeCloseTo(0);
    expect(q[1]).toBeCloseTo(1);
    const d = Math.SQRT1_2;
    tumbleAt({ x: d, y: d, z: 0, speed: 5 }, 37, m);
    const r = apply([1, 2, 3]);
    expect(Math.hypot(r[0]!, r[1]!, r[2]!)).toBeCloseTo(Math.hypot(1, 2, 3));
    const ax = apply([d, d, 0]);
    expect(ax[0]).toBeCloseTo(d);
    expect(ax[2]).toBeCloseTo(0);
  });

  it('with a wobble stays a rotation and moves its own axis (a second axis is rolling)', () => {
    tumbleAt({ x: 0, y: 1, z: 0, speed: 16, wobble: 0.41 }, 0, m);
    expect(m.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    tumbleAt({ x: 0, y: 1, z: 0, speed: 16, wobble: 0.41 }, 40, m);
    const r = apply([1, 2, 3]);
    expect(Math.hypot(r[0]!, r[1]!, r[2]!)).toBeCloseTo(Math.hypot(1, 2, 3));
    expect(apply([0, 1, 0])[1]).toBeLessThan(0.999);
    tumbleAt({ x: 0.6, y: 0, z: 0.8, speed: 16, wobble: 0.41 }, 40, m);
    expect(m[0]! * m[4]! * m[8]!).not.toBeNaN();
  });

  it('turns the other way for a negative speed', () => {
    tumbleAt({ x: 0, y: 0, z: 1, speed: -8 }, 64, m);
    expect(apply([1, 0, 0])[1]).toBeCloseTo(-1);
  });
});

describe('loot motion', () => {
  const o = { x: 10, y: 20, radius: 3, period: 400, phase: 0 };
  const p = [0, 0, 0];

  it('orbits a circle: a quarter turn each quarter period, the radius kept', () => {
    orbitAt(o, 0, p);
    expect(p[0]).toBeCloseTo(13);
    expect(p[1]).toBeCloseTo(20);
    orbitAt(o, 100, p);
    expect(p[0]).toBeCloseTo(10);
    expect(p[1]).toBeCloseTo(23);
    orbitAt(o, 200, p);
    expect(p[0]).toBeCloseTo(7);
    expect(p[1]).toBeCloseTo(20);
    for (const c of [0, 37, 151, 399]) {
      orbitAt(o, c, p);
      expect(Math.hypot(p[0]! - 10, p[1]! - 20)).toBeCloseTo(3);
    }
  });

  it('starts ahead by its phase, turns the other way for a negative period, repeats each period', () => {
    orbitAt({ ...o, phase: 0.25 }, 0, p);
    expect([p[0], p[1]]).toEqual([expect.closeTo(10), expect.closeTo(23)]);
    orbitAt({ ...o, period: -400 }, 100, p);
    expect(p[1]).toBeCloseTo(17);
    orbitAt(o, 37, p);
    const a = [p[0], p[1]];
    orbitAt(o, 437, p);
    expect(p[0]).toBeCloseTo(a[0]!);
    expect(p[1]).toBeCloseTo(a[1]!);
  });

  it('bobs about its height within its amplitude', () => {
    const b = { amp: 10, period: 150, phase: 0 };
    expect(bobAt(b, 0)).toBeCloseTo(0);
    expect(bobAt(b, 37.5)).toBeCloseTo(10);
    expect(bobAt(b, 112.5)).toBeCloseTo(-10);
  });

  it('throws an item from the actor onto its tile, bounces once, then rests', () => {
    const d = { x: 4, y: 4, height: 100, start: 1000 };
    expect(dropAt(d, 8, 6, 24, 150, 999, p)).toBe(false);
    dropAt(d, 8, 6, 24, 150, 1000, p);
    expect(p).toEqual([4, 4, 100]);
    dropAt(d, 8, 6, 24, 150, 1000 + LOOT.fall / 2, p);
    expect(p[0]).toBeGreaterThan(4);
    expect(p[0]).toBeLessThan(8);
    // Over the straight line at the middle: the arc.
    expect(p[2]).toBeGreaterThan((100 + 24) / 2 + 100);
    dropAt(d, 8, 6, 24, 150, landedAt(d), p);
    expect(p).toEqual([8, 6, 24]);
    dropAt(d, 8, 6, 24, 150, landedAt(d) + LOOT.bounce / 2, p);
    expect(p[2]).toBeGreaterThan(24);
    dropAt(d, 8, 6, 24, 150, landedAt(d) + LOOT.bounce + 5, p);
    expect(p).toEqual([8, 6, 24]);
  });

  it('eases 0..1', () => {
    expect([smooth(-1), smooth(0), smooth(0.5), smooth(1), smooth(3)]).toEqual([0, 0, 0.5, 1, 1]);
  });

  it('tints an item with its beam hue (0..63), its lightness and saturation left alone', () => {
    expect(beamTint(255, 0, 0)).toEqual({ h: 0, s: -1, l: -1, amount: LOOT.tintAmount });
    expect(beamTint(0, 255, 0).h).toBe(21);
    expect(beamTint(0, 0, 255).h).toBe(43);
    expect(beamTint(176, 96, 255).h).toBeGreaterThan(43);
    expect(beamTint(176, 96, 255).h).toBeLessThanOrEqual(63);
    expect(beamTint(90, 90, 90).h).toBe(0);
  });

  it('colours a rim shell with the beam hue at its own lightness and full saturation', () => {
    const hsl = rimHsl(176, 96, 255, RIM.inner.light);
    expect(hsl >> 10).toBe(beamTint(176, 96, 255).h);
    expect((hsl >> 7) & 7).toBe(RIM.sat);
    expect(hsl & 127).toBe(RIM.inner.light);
    // The outer shell is the deeper one (it gives the band an edge on pale floors).
    expect(RIM.outer.light).toBeLessThan(RIM.inner.light);
    expect(RIM.outer.px).toBeGreaterThan(RIM.inner.px);
  });

  it('drifts each mote up off the item, fading in and out with no flare, the same for the same cycle', () => {
    const out = new Float32Array(MOTE.max * MOTE_FLOATS), again = new Float32Array(MOTE.max * MOTE_FLOATS);
    let seen = 0;
    for (let cycle = 0; cycle < 2000; cycle += 7) {
      const n = moteField(42, MOTE.max, cycle, out);
      expect(moteField(42, MOTE.max, cycle, again)).toBe(n);
      expect(Array.from(again.subarray(0, n * MOTE_FLOATS))).toEqual(Array.from(out.subarray(0, n * MOTE_FLOATS)));
      for (let i = 0; i < n; i++) {
        const o = i * MOTE_FLOATS, s = out[o]! / MOTE.life[1];
        expect(out[o]!).toBeLessThan(MOTE.life[1]);
        expect(out[o + 2]!).toBeGreaterThanOrEqual(-MOTE.spread - 1e-3);
        expect(out[o + 2]!).toBeLessThanOrEqual(MOTE.spread + MOTE.rise * Math.min(1, out[o]! / MOTE.life[0]) + 1e-3);
        expect(Math.hypot(out[o + 1]!, out[o + 3]!)).toBeLessThanOrEqual(MOTE.spread + MOTE.out + 1e-3);
        expect(out[o + 5]!).toBeGreaterThanOrEqual(0);
        expect(out[o + 5]!).toBeLessThanOrEqual(1);
        expect(s).toBeGreaterThanOrEqual(0);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
    // Brightness is a smooth envelope: one cycle on never jumps (no twinkle).
    for (let cycle = 0; cycle < 600; cycle++) {
      const a = new Float32Array(MOTE_FLOATS), b = new Float32Array(MOTE_FLOATS);
      if (moteField(7, 1, cycle, a) && moteField(7, 1, cycle + 1, b) && b[0]! > a[0]!) expect(Math.abs(b[5]! - a[5]!)).toBeLessThan(0.05);
    }
  });
});
