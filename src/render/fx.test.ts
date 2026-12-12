import { describe, expect, it } from 'vitest';
import {
  BEAM_FLOATS, FLOOR_REACH, FOG_SHEETS, FX_FLOATS, FxWriter, REFLECTION, SPARKLE, SPARKLE_FLOATS, SPOTLIGHT, STAGE_FOG, emitBeams, emitShaft, emitSparkles, sparkleField,
  spotColor, stageFogColor, type LobbyStage, type LobbyStand,
} from './fx';
import { backdropTarget, buildLobbyFx, easeToward, lobbyScene } from './renderer';
import { LOOT } from './loot';
import { FX_FRAG } from './shaders/fx';
import { FRAG, VERT } from './shaders/main';

const decor: LobbyStand = { x: 4096, z: 4160, radius: 500, top: 600, tint: [0.66, 0.24, 0.22] };
const SIDE = 128 * 128;
const stage: LobbyStage = { stands: [decor], side: SIDE };
const at = (f: Float32Array, v: number, k: number): number => f[v * FX_FLOATS + k]!;

describe('boss select stage fx', () => {
  it('builds the backdrop quad in clip space, one floor quad at ground height and one quad per fog sheet over it', () => {
    const { floats, ranges } = buildLobbyFx(stage);
    expect(ranges.backdrop).toEqual([0, 6]);
    for (let v = 0; v < 6; v++) expect(Math.abs(at(floats, v, 0)) + Math.abs(at(floats, v, 1))).toBe(2);
    expect(ranges.floor).toEqual([6, 6]);
    expect(ranges.fog).toEqual([12, 6 * FOG_SHEETS.length]);
    expect(floats.length).toBe((12 + 6 * FOG_SHEETS.length) * FX_FLOATS);
    // The floor reaches well past the square each way at y = 0 (its edge never on screen).
    const xs = new Set<number>(), zs = new Set<number>();
    for (let v = 6; v < 12; v++) {
      expect(at(floats, v, 1)).toBe(0);
      xs.add(at(floats, v, 0));
      zs.add(at(floats, v, 2));
    }
    const edges = [SIDE / 2 - FLOOR_REACH, SIDE / 2 + FLOOR_REACH];
    expect([...xs].sort((a, b) => a - b)).toEqual(edges);
    expect([...zs].sort((a, b) => a - b)).toEqual(edges);
    expect(FLOOR_REACH).toBeGreaterThan(SIDE * 2);
    // Each sheet hugs the floor (up is negative y) and carries its noise scale, drift and alpha for the shader.
    FOG_SHEETS.forEach((s, i) => {
      for (let v = 12 + 6 * i; v < 18 + 6 * i; v++) {
        expect(at(floats, v, 1)).toBe(-s.height);
        expect(at(floats, v, 6)).toBeCloseTo(s.scale, 6);
        expect(at(floats, v, 8)).toBeCloseTo(s.drift, 6);
        expect(at(floats, v, 9)).toBeCloseTo(s.alpha, 6);
      }
    });
  });

  it('keeps the fog low, thin and slow, fainter higher up', () => {
    let last = -1, lastAlpha = 1;
    for (const s of FOG_SHEETS) {
      expect(s.height).toBeGreaterThan(last);
      expect(s.height).toBeLessThan(128);
      expect(s.alpha).toBeLessThan(lastAlpha);
      expect(s.alpha).toBeLessThanOrEqual(0.5);
      expect(s.drift).toBeLessThan(0.1);
      last = s.height;
      lastAlpha = s.alpha;
    }
  });

  it('draws no rings, no glyphs and no rising particles: the old sigil, pool and motes are gone', () => {
    const fx = import.meta.glob<string>('./fx.ts', { query: '?raw', import: 'default', eager: true })['./fx.ts']!;
    for (const gone of ['sigil', 'Sigil', 'emitPool', 'emitMotes', 'annulus', 'MOTE']) expect(fx).not.toContain(gone);
    expect(FX_FRAG).not.toContain('column');
  });

  it('twinkles a bounded, deterministic field of glints inside the front boss\'s cylinder', () => {
    const a = new Float32Array(SPARKLE.count * SPARKLE_FLOATS), b = new Float32Array(a.length);
    const alive: number[] = [];
    for (let t = 0; t < 40; t += 0.137) {
      const n = sparkleField(1000 + t, decor.radius, decor.top, a);
      expect(n).toBeLessThanOrEqual(SPARKLE.count);
      // A pure function of time.
      expect(sparkleField(1000 + t, decor.radius, decor.top, b)).toBe(n);
      expect(Array.from(b.subarray(0, n * SPARKLE_FLOATS))).toEqual(Array.from(a.subarray(0, n * SPARKLE_FLOATS)));
      alive.push(n);
      for (let i = 0; i < n; i++) {
        const o = i * SPARKLE_FLOATS;
        expect(Math.hypot(a[o]!, a[o + 1]!)).toBeLessThanOrEqual(decor.radius);
        expect(a[o + 2]).toBeGreaterThanOrEqual(0);
        expect(a[o + 2]).toBeLessThanOrEqual(decor.top);
        expect(a[o + 3]).toBeGreaterThanOrEqual(SPARKLE.size[0]);
        expect(a[o + 3]).toBeLessThanOrEqual(SPARKLE.size[1]);
        expect(a[o + 4]).toBeGreaterThanOrEqual(0);
        expect(a[o + 4]).toBeLessThan(0.35 + SPARKLE.flare + 1e-6);
      }
    }
    // A few dozen alive at once on average, never all and never none.
    const mean = alive.reduce((x, y) => x + y, 0) / alive.length;
    expect(mean).toBeGreaterThan(SPARKLE.count * 0.45);
    expect(mean).toBeLessThan(SPARKLE.count * 0.9);
    expect(Math.min(...alive)).toBeGreaterThan(0);
  });

  it('fades each glint in from 0 at birth and out to 0 at death, flaring once in between', () => {
    // Follow one glint slot (the first alive at t0) at a fine step: brightness starts and ends near 0.
    const f = new Float32Array(SPARKLE.count * SPARKLE_FLOATS);
    const fieldOf = (t: number): Map<number, number> => {
      // Slot identity: the glint's size is fixed per slot.
      const n = sparkleField(t, decor.radius, decor.top, f), m = new Map<number, number>();
      for (let i = 0; i < n; i++) m.set(f[i * SPARKLE_FLOATS + 3]!, f[i * SPARKLE_FLOATS + 4]!);
      return m;
    };
    const dt = 0.001;
    let checked = 0;
    for (const [size] of fieldOf(500)) {
      // Walk back to its birth and forward to its death.
      let t0 = 500, t1 = 500, peak = 0;
      while (fieldOf(t0 - dt).has(size)) {
        t0 -= dt;
        peak = Math.max(peak, fieldOf(t0).get(size)!);
      }
      while (fieldOf(t1 + dt).has(size)) {
        t1 += dt;
        peak = Math.max(peak, fieldOf(t1).get(size)!);
      }
      expect(fieldOf(t0).get(size)!).toBeLessThan(0.01);
      expect(fieldOf(t1).get(size)!).toBeLessThan(0.01);
      expect(peak).toBeGreaterThan(1);
      expect(t1 - t0).toBeGreaterThan(SPARKLE.life[0] - 0.01);
      expect(t1 - t0).toBeLessThan(SPARKLE.life[1] + 0.01);
      if (++checked >= 3) break;
    }
    expect(checked).toBe(3);
  });

  it('builds the shaft and glint quads round the stand, scaled by the spot weight', () => {
    const w = new FxWriter(8), field = new Float32Array(SPARKLE.count * SPARKLE_FLOATS), rgb: [number, number, number] = [0, 0, 0];
    spotColor(decor.tint, rgb);
    for (const c of rgb) expect(c).toBeGreaterThan(0.7);
    expect(rgb[0]).toBeGreaterThan(rgb[2]);
    emitShaft(w, decor, 0.5, 1, 0, rgb);
    expect(w.count).toBe(6);
    const d = w.floats();
    for (let v = 0; v < 6; v++) {
      // Through the axis, across the camera's right, from the floor up past the boss.
      expect(Math.abs(at(d, v, 0) - decor.x)).toBeCloseTo(decor.radius * SPOTLIGHT.shaftWidth, 3);
      expect(at(d, v, 2)).toBe(decor.z);
      expect([0, -(decor.top * SPOTLIGHT.shaftHeight + SPOTLIGHT.shaftExtra)]).toContain(at(d, v, 1));
      expect(at(d, v, 9)).toBeCloseTo(0.5 * SPOTLIGHT.shaft, 6);
    }
    const n = sparkleField(77, decor.radius, decor.top, field);
    emitSparkles(w, decor, field, n, 0, rgb);
    expect(w.count).toBe(6);
    emitSparkles(w, decor, field, n, 1, rgb);
    expect(w.count).toBeGreaterThan(6);
    expect(w.count).toBeLessThanOrEqual(6 + 6 * n);
  });

  it('slides every glow corner toward the eye along its own ray, so the picture stays put', () => {
    const list = new Float32Array(BEAM_FLOATS);
    list.set([100, 50, 200, 1, 0.5, 0, 1, 1, 3, 0]);
    const flat = new FxWriter(16), pulled = new FxWriter(16);
    emitBeams(flat, list, 1, 1, 0, 100, 50, 900);
    emitBeams(pulled, list, 1, 1, 0, 100, 50, 900, LOOT.pull);
    const a = flat.floats(), b = pulled.floats();
    for (let v = 0; v < 12; v++) {
      const from = [at(a, v, 0), at(a, v, 1), at(a, v, 2)], to = [at(b, v, 0), at(b, v, 1), at(b, v, 2)];
      const d0 = Math.hypot(100 - from[0]!, 50 - from[1]!, 900 - from[2]!), d1 = Math.hypot(100 - to[0]!, 50 - to[1]!, 900 - to[2]!);
      expect(d0 - d1).toBeCloseTo(LOOT.pull, 3);
      // Same ray: the offset is parallel to the vector to the eye.
      const off = [to[0]! - from[0]!, to[1]! - from[1]!, to[2]! - from[2]!], ray = [100 - from[0]!, 50 - from[1]!, 900 - from[2]!];
      const cross = [off[1]! * ray[2]! - off[2]! * ray[1]!, off[2]! * ray[0]! - off[0]! * ray[2]!, off[0]! * ray[1]! - off[1]! * ray[0]!];
      for (const c of cross) expect(Math.abs(c)).toBeLessThan(1e-2);
    }
  });

  it('builds a loot glow as a halo and a floor pool, never taller than about an item, fading with height', () => {
    const w = new FxWriter(16), list = new Float32Array(BEAM_FLOATS);
    list.set([100, 50, 200, 1, 0.5, 0, 1, 1, 3, 0]);
    emitBeams(w, list, 1, 1, 0, 100, 50, 900);
    expect(w.count).toBe(12);
    const d = w.floats();
    const top = (v: number) => at(d, v, 1);
    // Halo (first quad) stays within its radius of the item; the pool (second) lies flat just above the floor.
    for (let v = 0; v < 6; v++) expect(Math.abs(top(v) - 50)).toBeLessThanOrEqual(LOOT.haloRadius + 1e-3);
    for (let v = 6; v < 12; v++) expect(top(v)).toBe(50 - LOOT.poolLift);
    // The halo stands behind the item, away from the eye (100, 900): farther than the item's z of 200.
    for (let v = 0; v < 6; v++) expect(at(d, v, 2)).toBeCloseTo(200 - LOOT.haloBack, 6);
    const low = at(d, 6, 9);
    list[BEAM_FLOATS - 1] = 300;
    w.reset();
    emitBeams(w, list, 1, 1, 0, 100, 50, 900);
    expect(at(w.floats(), 6, 9)).toBeLessThan(low);
    expect(at(w.floats(), 0, 9)).toBeCloseTo(LOOT.haloGain, 6);
  });

  it('aims the backdrop at the boss axis in clip space and eases it frame-rate independently', () => {
    const out = new Float32Array(7);
    backdropTarget({ x: 960, y: 600 }, { x: 960, y: 200 }, 1280, 720, [0.1, 0.2, 0.3], out);
    expect(out[0]).toBeCloseTo(0.5, 6);
    expect(out[1]).toBeCloseTo(1 - 1200 / 720, 6);
    expect(out[2]).toBeCloseTo(1 - 400 / 720, 6);
    expect(out[3]).toBeCloseTo(1280 / 720, 6);
    expect(Array.from(out.slice(4))).toEqual([0.1, 0.2, 0.3].map((x) => Math.fround(x)));
    // Easing over 0.2 s in one step or twenty lands at the same place.
    const a = new Float32Array([0]), b = new Float32Array([0]);
    easeToward(a, [1], 0.2, 0.2);
    for (let i = 0; i < 20; i++) easeToward(b, [1], 0.01, 0.2);
    expect(a[0]).toBeCloseTo(1 - Math.exp(-1), 5);
    expect(b[0]).toBeCloseTo(a[0]!, 5);
  });

  it('gives the stage a flat pickable grid with no terrain (the floor is the fx quad)', () => {
    const s = lobbyScene({ regions: [], planes: [0], baseX: 6400, baseY: 6400, terrainPaint: null, size: 64, lobby: stage });
    expect(s.grid.width).toBe(64);
    expect(s.grid.height).toBe(64);
    expect(s.grid.heightAt(4000, 4000, 0)).toBe(0);
    expect(s.opaqueCount).toBe(0);
    expect(s.alphaCount).toBe(0);
  });

  it('fades the dark past the front boss toward the backdrop base colour', () => {
    expect(STAGE_FOG.depth).toBeGreaterThan(1000);
    const c: [number, number, number] = [0, 0, 0];
    stageFogColor(0.66, 0.24, 0.22, c);
    // The fx shader's haze: base + fogTint * 0.035, the backdrop's mean.
    const base = [0.03 * 0.66 + 0.01, 0.03 * 0.24 + 0.009, 0.03 * 0.22 + 0.012];
    const fog = [0.3 * 0.66 + 0.035, 0.3 * 0.24 + 0.035, 0.3 * 0.22 + 0.04];
    c.forEach((v, i) => expect(v).toBeCloseTo(base[i]! + fog[i]! * 0.035, 9));
    for (const s of ['uTint * 0.03 + vec3(0.01, 0.009, 0.012)', 'uTint * 0.3 + vec3(0.035, 0.035, 0.04)', 'vec3 haze = base + fogTint * 0.035;']) expect(FX_FRAG).toContain(s);
  });

  it('mirrors the models about the ground in the scene shader, faint and fading fast with depth below the floor', () => {
    expect(VERT).toContain('if (uReflect.a > 0.0) wp.y = -wp.y;');
    expect(FRAG).toContain('exp(-max(vBelow, 0.0))');
    // Reflection uniforms stay in the vertex stage (GL1 stages may differ in float precision).
    expect(FRAG).not.toMatch(/uniform\s+\w+\s+uReflect/);
    expect(REFLECTION.gain).toBeLessThan(0.8);
    expect(REFLECTION.falloff).toBeLessThan(256);
    for (const t of REFLECTION.tint) expect(t).toBeLessThan(1);
  });

  it('lifts only the lit stands\' models in the vertex stage, off (gain 0) everywhere else', () => {
    expect(VERT).toContain('vLit = 1.0 + spotLift(uSpotA, pos.xz) + spotLift(uSpotB, pos.xz);');
    expect(FRAG).toContain('rgb *= vLit;');
    expect(FRAG).not.toMatch(/uniform\s+\w+\s+uSpot/);
    expect(SPOTLIGHT.lift).toBeLessThan(0.5);
    // Floor patch thins the cover (stronger mirror image) but never removes it.
    expect(SPOTLIGHT.floorReflect).toBeLessThan(1);
  });
});
