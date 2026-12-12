// Boss select stage (`LobbyStage`, own design): the bosses stand on black glass in fog. A near-black backdrop with
// a slow large-scale fog gradient and a broad soft wash of light from above (drawn per pixel by the fx shader), a
// dark glossy floor that shows a faint fading mirror image of each boss (the renderer draws the posed models a
// second time mirrored about the ground, shaders/main.ts uReflect), and thin sheets of ground fog in the front
// boss's group tint drifting over it, thicker with distance. A soft spotlight from above singles out the front boss
// (a shaft in the fog, a lit patch on the glass, the model lifted) with small glints twinkling in it. Geometry is a
// few big quads built on the CPU in local units (x east, y down, z north) as FX_FLOATS floats per vertex, plus the
// shaft and glint quads rebuilt each frame; the look is all in the shader.

import { LOOT } from './loot';

/** One boss on the stage (local units; tint rgb 0..1). */
export interface LobbyStand {
  /** Ground centre: the boss's vertical axis (footprint centre). */
  readonly x: number;
  readonly z: number;
  /** Its bounding cylinder's radius: the fog thins inside it. */
  readonly radius: number;
  /** Its height: the backdrop's wash is placed from it. */
  readonly top: number;
  /** The group's muted hue: fog, floor sheen and backdrop. */
  readonly tint: readonly [number, number, number];
}

/** Every boss's stand and the side of the square floor (units, from the scene's base). */
export interface LobbyStage {
  readonly stands: readonly LobbyStand[];
  readonly side: number;
}

/** x y z, normal x y z, r g b a. */
export const FX_FLOATS = 10;

/** Growable float stream of fx vertices. */
export class FxWriter {
  data: Float32Array;
  count = 0;
  constructor(capacity = 1024) {
    this.data = new Float32Array(capacity * FX_FLOATS);
  }
  reset(): void {
    this.count = 0;
  }
  push(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, g: number, b: number, a: number): void {
    if ((this.count + 1) * FX_FLOATS > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    const o = this.count * FX_FLOATS;
    const d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = nx; d[o + 4] = ny; d[o + 5] = nz;
    d[o + 6] = r; d[o + 7] = g; d[o + 8] = b; d[o + 9] = a;
    this.count++;
  }
  floats(): Float32Array {
    return this.data.subarray(0, this.count * FX_FLOATS);
  }
}

/** Full-screen quad in clip space; the fx shader's backdrop mode colours it per pixel. */
export function emitBackdrop(w: FxWriter): void {
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) w.push(x, y, 0, 0, 0, 0, 0, 0, 0, 1);
}

/**
 * How far floor and fog reach from the square's centre each way (units): past anything the ring camera sees, so
 * their edge is never on screen (the shader fades them out long before).
 */
export const FLOOR_REACH = 40000;

/** A horizontal quad round the square's centre at height y (up is negative), every vertex carrying `c` as its colour. */
function groundQuad(w: FxWriter, side: number, y: number, c: readonly [number, number, number, number]): void {
  const a = side / 2 - FLOOR_REACH, b = side / 2 + FLOOR_REACH;
  for (const [x, z] of [[a, a], [b, a], [b, b], [a, a], [b, b], [a, b]] as const) w.push(x, y, z, 0, -1, 0, c[0], c[1], c[2], c[3]);
}

/** The glass floor: one quad at ground height (its colour is the shader's). */
export function emitFloor(side: number, w: FxWriter): void {
  groundQuad(w, side, 0, [0, 0, 0, 1]);
}

/**
 * The ground fog's sheets (own values): height over the floor (units), noise scale (cycles per 1000 units), drift
 * (noise units per second, along x), peak alpha. Thin, low and slow; the upper ones fainter.
 */
export const FOG_SHEETS: readonly { readonly height: number; readonly scale: number; readonly drift: number; readonly alpha: number }[] = [
  { height: 6, scale: 0.9, drift: 0.035, alpha: 0.5 },
  { height: 26, scale: 1.2, drift: 0.05, alpha: 0.36 },
  { height: 64, scale: 1.6, drift: 0.065, alpha: 0.24 },
  { height: 120, scale: 2.1, drift: 0.08, alpha: 0.14 },
];

/** The fog sheets as ground quads, each carrying (scale, seed, drift, alpha) in its vertex colour for the shader. */
export function emitFogSheets(side: number, w: FxWriter): void {
  FOG_SHEETS.forEach((s, i) => groundQuad(w, side, -s.height, [s.scale, 13.7 * (i + 1), s.drift, s.alpha]));
}

/**
 * The dark past the front boss: linear fog by ground distance from its axis, from its radius (so the front boss
 * is never touched) over `depth` units, toward the backdrop's base colour. Own value.
 */
export const STAGE_FOG = { depth: 5000 } as const;

/** The backdrop's mean colour for a tint (the fx shader's `haze`: base plus a little fog), into `out`. */
export function stageFogColor(r: number, g: number, b: number, out: [number, number, number]): void {
  out[0] = r * 0.0405 + 0.011225;
  out[1] = g * 0.0405 + 0.010225;
  out[2] = b * 0.0405 + 0.0134;
}

/**
 * The mirror image under the floor (main shader uReflect): its brightness at the floor and the depth below it
 * (units) over which it falls to 1 / e, dimmed toward a cool tint. Own values: faint and short.
 */
export const REFLECTION = { gain: 0.75, falloff: 170, tint: [0.82, 0.86, 0.95] } as const;

/** Units below the stage floor past which model faces are not drawn (main shader uClipY): a boss rising out of it. */
export const STAGE_CLIP_Y = 4;

/**
 * The spotlight on the front boss (own values). `lift`: model brightness gain inside its cylinder (main shader
 * uSpotA / uSpotB). Floor patch: `floorRadius` (times the stand radius, Gaussian 1 / e radius), `floorGain` (light
 * added), `floorReflect` (share of the floor's cover taken off at its centre, so the mirror image shows stronger).
 * Shaft (a soft vertical quad through the boss's axis, facing the eye): `shaft` brightness, `shaftWidth` (half
 * width at the floor, times the radius), `shaftTop` (its width up top, share of that), `shaftHeight` (over the
 * boss's top, times the top, plus `shaftExtra` units).
 */
export const SPOTLIGHT = {
  lift: 0.22,
  floorRadius: 1.5,
  floorGain: 0.35,
  floorReflect: 0.45,
  shaft: 0.1,
  shaftWidth: 1.25,
  shaftTop: 0.45,
  shaftHeight: 1.6,
  shaftExtra: 500,
} as const;

/** The spotlight's colour for a group tint: warm white, a little of the tint. */
export function spotColor(tint: readonly [number, number, number], out: [number, number, number]): void {
  out[0] = 0.82 + tint[0] * 0.18;
  out[1] = 0.78 + tint[1] * 0.18;
  out[2] = 0.7 + tint[2] * 0.18;
}

/**
 * Glints twinkling on and round the front boss (own values): `count` slots, each showing one glint for `life`
 * seconds then dark for `rest` (so about two thirds are alive), at a new place in the cylinder each time (within
 * `fill` of its radius), rising `drift` units a second; half size `size` CSS px; brightness 0 at birth and death
 * with one brief `flare`; `strength` scales them all.
 */
export const SPARKLE = {
  count: 28,
  life: [1.6, 3.6],
  rest: [0.4, 1.6],
  fill: 0.92,
  drift: 10,
  size: [1.5, 3.5],
  flare: 1.25,
  strength: 0.32,
} as const;

/** Floats per glint in a sparkleField: dx, dz (from the axis, units), height over the floor, half size (px), brightness. */
export const SPARKLE_FLOATS = 5;

/** Deterministic hash of two integers to 0..1. */
function hash01(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b + 0x632be5ab) | 0, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const lerp = (r: readonly [number, number], t: number): number => r[0] + (r[1] - r[0]) * t;

/**
 * The glints alive at `t` seconds in a cylinder (radius, top; units), written into `out` (SPARKLE_FLOATS each, at
 * least SPARKLE.count * SPARKLE_FLOATS long); returns how many. A pure function of t: no state, no allocation.
 */
export function sparkleField(t: number, radius: number, top: number, out: Float32Array): number {
  let n = 0;
  for (let i = 0; i < SPARKLE.count; i++) {
    const life = lerp(SPARKLE.life, hash01(i, -1)), period = life + lerp(SPARKLE.rest, hash01(i, -2));
    const local = t + hash01(i, -3) * period, cycle = Math.floor(local / period), age = local - cycle * period;
    if (age >= life) continue;
    const s = age / life;
    const ang = hash01(i, cycle * 4) * 2 * Math.PI + 0.12 * age;
    const r = radius * SPARKLE.fill * Math.sqrt(hash01(i, cycle * 4 + 1));
    const h0 = top * (0.06 + 0.84 * hash01(i, cycle * 4 + 2));
    const peak = 0.3 + 0.4 * hash01(i, cycle * 4 + 3);
    const env = Math.sin(Math.PI * s) ** 2;
    const o = n * SPARKLE_FLOATS;
    out[o] = Math.cos(ang) * r;
    out[o + 1] = Math.sin(ang) * r;
    out[o + 2] = Math.min(top, h0 + SPARKLE.drift * age);
    out[o + 3] = lerp(SPARKLE.size, hash01(i, -4));
    out[o + 4] = env * (0.35 + SPARKLE.flare * Math.exp(-(((s - peak) / 0.07) ** 2)));
    n++;
  }
  return n;
}

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const;

/**
 * The spotlight's shaft over a stand: one rectangle through its axis facing the eye (`rx`, `rz`: the camera's
 * right on the ground), from the floor to SPOTLIGHT's height. Normal = (across -1..1, up 0..1, 0); colour rgb and
 * its brightness in alpha (the fx shader's mode 4 shapes it).
 */
export function emitShaft(w: FxWriter, s: LobbyStand, weight: number, rx: number, rz: number, rgb: readonly [number, number, number]): void {
  const hw = s.radius * SPOTLIGHT.shaftWidth, h = s.top * SPOTLIGHT.shaftHeight + SPOTLIGHT.shaftExtra;
  for (const [cx, cy] of CORNERS) {
    const up = (cy + 1) / 2;
    w.push(s.x + rx * hw * cx, -h * up, s.z + rz * hw * cx, cx, up, 0, rgb[0], rgb[1], rgb[2], weight * SPOTLIGHT.shaft);
  }
}

/**
 * `count` glints of a sparkleField over a stand as screen-facing quads (mode 5): position the glint, normal =
 * (corner x, corner y, half size px), colour rgb and brightness times `weight` in alpha.
 */
export function emitSparkles(w: FxWriter, s: LobbyStand, field: Float32Array, count: number, weight: number, rgb: readonly [number, number, number]): void {
  for (let i = 0; i < count; i++) {
    const o = i * SPARKLE_FLOATS, b = field[o + 4]! * weight * SPARKLE.strength;
    if (b <= 0.002) continue;
    for (const [cx, cy] of CORNERS) w.push(s.x + field[o]!, -field[o + 2]!, s.z + field[o + 1]!, cx, cy, field[o + 3]!, rgb[0], rgb[1], rgb[2], b);
  }
}

/** Floats per loot glow in the renderer's list: x, ground y, z, r, g, b (0..1), swell 0..1, size (item scale over 128, scene scale in it), seed, item height. */
export const BEAM_FLOATS = 10;

/**
 * `count` rarity glows from a list of BEAM_FLOATS each: a soft halo quad facing the eye (`rx`, `rz`: the camera's right
 * on the ground) just behind the item as seen from the eye (`ex`, `ey`, `ez`; a quad through the spinning item cut its depth
 * and the glow flickered), and a soft light pool flat on the floor under it, LOOT.poolLift above it (the map's relief
 * and tile steps cut a pool lying at the floor's own height) that fades as the item rises.
 * Normal = (across -1..1, along -1..1, seed); colour rgb and brightness in alpha (the fx shader's mode 6 shapes both).
 */
export function emitBeams(w: FxWriter, list: Float32Array, count: number, rx: number, rz: number, ex: number, ey: number, ez: number, pull = 0): void {
  for (let i = 0; i < count; i++) {
    const o = i * BEAM_FLOATS, k = list[o + 7]!, swell = list[o + 6]!, up = list[o + 9]!;
    const x = list[o]!, gy = list[o + 1]!, z = list[o + 2]!, seed = list[o + 8]!, r = list[o + 3]!, g = list[o + 4]!, b = list[o + 5]!;
    const hr = LOOT.haloRadius * k * swell, pr = LOOT.poolRadius * k * swell;
    // Along the eye's ray through the item's centre, so the halo still lands on the item on screen.
    const my = gy - up, al = Math.hypot(x - ex, my - ey, z - ez) || 1, back = (LOOT.haloBack * k) / al;
    const ax = (x - ex) * back, ay = (my - ey) * back, az = (z - ez) * back;
    const ha =LOOT.haloGain * Math.min(1, swell * 2), pa = LOOT.poolGain * Math.min(1, swell * 2) / (1 + up / (LOOT.poolReach * k));
    // The glow is depth tested, so a model in front of it hides it. Each corner slides toward the eye along its own
    // ray (the picture does not move) by pull, so terrain and relief under it never cut it.
    const near = (px: number, py: number, pz: number, cx: number, cy: number, a: number): void => {
      const d = Math.hypot(ex - px, ey - py, ez - pz) || 1, f = (pull * k) / d;
      w.push(px + (ex - px) * f, py + (ey - py) * f, pz + (ez - pz) * f, cx, cy, seed, r, g, b, a);
    };
    for (const [cx, cy] of CORNERS) near(x + ax + rx * hr * cx, my + ay - hr * cy, z + az + rz * hr * cx, cx, cy, ha);
    for (const [cx, cy] of CORNERS) near(x + pr * cx, gy - LOOT.poolLift, z + pr * cy, cx, cy, pa);
  }
}
