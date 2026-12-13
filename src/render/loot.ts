// Motion and look of floating scene items (stage embed `orbit`, `hover`, `drop`, `beam`; docs/embed.md "Loot").
// Own values, by eye. Pure (no imports) so tests run in node; times are client cycles (20 ms).

export const LOOT = {
  /** An item scales in over this many cycles from the tick it appears. */
  pop: 12,
  /** A dropped item's flight, cycles, from the actor to its tile. */
  fall: 34,
  /** Apex of the throw above the straight line, units per scene tile of scale. */
  arc: 150,
  /** The bounce after landing: cycles and height in units. */
  bounce: 14,
  bounceHeight: 26,
  /** Share (of 128) the item under a beam is pulled toward the beam's hue; its lightness and saturation are kept. */
  tintAmount: 20,
} as const;

/**
 * Rarity motes (own values, by eye): tiny soft specks in the item's colour that leave it and drift slowly up and out,
 * fading in and out with no flare (steady, never a twinkle). Lengths are units per scene tile of scale; times cycles.
 */
export const MOTE = {
  /** A mote's life and the pause before its slot shows the next one. */
  life: [130, 210],
  rest: [20, 90],
  /** Born this far from the item's centre (inside the item, so it seems to come off it). */
  spread: 24,
  /** Over its life it rises this far and drifts this far outward. */
  rise: 44,
  out: 16,
  /** Half size on screen, px. */
  size: [3, 4.6],
  /** Peak brightness (added light) and the share of white mixed into the item's colour. */
  gain: 1.1,
  white: 0.45,
  /** The motes and the rim swell in over this many cycles from the item's appearance or landing. */
  swell: 36,
  /** Default motes per item, and the most an item may ask for. */
  count: 4,
  max: 8,
} as const;

/**
 * Rarity rim (own values, by eye): the item's own faces drawn again pushed out along their normals and seen from
 * behind (an inverted hull), so only a thin band in the rarity colour shows round the item's silhouette. Two shells
 * make it soft and readable on any floor: a bright inner line and a wider, deeper, fainter outer one. Widths are
 * screen px, light the game HSL lightness 0..127, alpha 0..255 opacity.
 */
export const RIM = {
  inner: { px: 1.1, light: 92, alpha: 170 },
  outer: { px: 2.4, light: 56, alpha: 90 },
  /** Widths are at most this share of the model's size on screen (scaled alike for both shells). */
  fit: 0.06,
  /** Saturation 0..7 of both shells. */
  sat: 7,
  /** Per extra mote over MOTE.count, the opacity grows by this share (a mega item's rim is a little richer). */
  perGlint: 0.12,
  /** How much an edge vertex is pushed out from the item's centre as well as along its normal (flat parts get a rim too). */
  radial: 0.6,
  /** Pushed back from the eye by this share of the item's box diagonal: the item's nearer parts hide the band inside it. */
  back: 0.2,
} as const;

/** The game hue 0..63 of an rgb colour (0..255). */
function hue64(r: number, g: number, b: number): number {
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let hue = 0;
  if (d > 0) {
    if (mx === r) hue = ((g - b) / d + 6) % 6;
    else if (mx === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
  }
  return Math.min(63, Math.round((hue / 6) * 64));
}

/** Packed game HSL of a rim shell: the rgb colour's hue at RIM.sat and lightness `light` 0..127. */
export const rimHsl = (r: number, g: number, b: number, light: number): number => (hue64(r, g, b) << 10) | (RIM.sat << 7) | (light & 127);

/** Floats per mote in a moteField: age (cycles), dx, dy (up), dz (scene-tile units), half size px, brightness 0..1. */
export const MOTE_FLOATS = 6;

/** Deterministic hash of three integers to 0..1. */
function hash3(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b + 0x632be5ab) | 0, 0xc2b2ae35) ^ Math.imul((c + 0x27d4eb2f) | 0, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const span = (r: readonly [number, number], t: number): number => r[0] + (r[1] - r[0]) * t;

/**
 * The `count` motes of an item (`seed`) alive at a client cycle, written into `out` (MOTE_FLOATS each); returns how
 * many. Pure in the cycle: no state, no allocation. A mote's birth cycle is `cycle - age`.
 */
export function moteField(seed: number, count: number, cycle: number, out: Float32Array): number {
  let n = 0;
  for (let i = 0; i < count; i++) {
    const life = span(MOTE.life, hash3(seed, i, -1)), period = life + span(MOTE.rest, hash3(seed, i, -2));
    const local = cycle + hash3(seed, i, -3) * period, round = Math.floor(local / period), age = local - round * period;
    if (age >= life) continue;
    const s = age / life;
    // A random point in a ball round the centre, and the outward drift along its own bearing.
    const ang = hash3(seed, i, round * 4) * 2 * Math.PI, cz = hash3(seed, i, round * 4 + 1) * 2 - 1;
    const rr = Math.cbrt(hash3(seed, i, round * 4 + 2)), ring = Math.sqrt(1 - cz * cz);
    const ux = Math.cos(ang) * ring, uz = Math.sin(ang) * ring;
    const o = n * MOTE_FLOATS;
    out[o] = age;
    out[o + 1] = ux * (MOTE.spread * rr + MOTE.out * s);
    out[o + 2] = cz * MOTE.spread * rr + MOTE.rise * s;
    out[o + 3] = uz * (MOTE.spread * rr + MOTE.out * s);
    out[o + 4] = span(MOTE.size, hash3(seed, i, round * 4 + 3));
    out[o + 5] = Math.sin(Math.PI * s) ** 2;
    n++;
  }
  return n;
}

/** 0..1 eased: slow at both ends. */
export const smooth = (t: number): number => {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

export interface Orbit {
  /** Centre, world tiles (fractional). */
  readonly x: number;
  readonly y: number;
  /** World tiles. */
  readonly radius: number;
  /** Cycles for a whole turn; negative turns the other way. */
  readonly period: number;
  /** Turns (0..1) the circle is ahead at cycle 0. */
  readonly phase: number;
  /** The centre slides to (x, y) from the glide's point between its cycles `from` and `to` (a moving boss). */
  readonly glide?: { readonly x: number; readonly y: number; readonly from: number; readonly to: number };
}

/** The point (world tiles) on the circle at a client cycle, written into out[0..1]. */
export function orbitAt(o: Orbit, cycle: number, out: number[]): void {
  const a = 2 * Math.PI * (o.phase + cycle / o.period), g = o.glide;
  const u = g && cycle < g.to ? Math.max(0, (cycle - g.from) / (g.to - g.from)) : 1;
  out[0] = (g ? g.x + (o.x - g.x) * u : o.x) + Math.cos(a) * o.radius;
  out[1] = (g ? g.y + (o.y - g.y) * u : o.y) + Math.sin(a) * o.radius;
}

export interface Tumble {
  /** Unit axis (model space). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** JAU11 per client cycle (2048 = a whole turn); negative turns the other way. */
  readonly speed: number;
  /** A second roll about an axis square to the first at this share of `speed` (absent = one axis). */
  readonly wobble?: number;
}

const rotA = new Float64Array(9), rotB = new Float64Array(9);

/** Row-major rotation about unit (x, y, z) by `a` radians (Rodrigues) into out[0..8]. */
function axisAngle(x: number, y: number, z: number, a: number, out: number[] | Float32Array | Float64Array): void {
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  out[0] = c + x * x * k; out[1] = x * y * k - z * s; out[2] = x * z * k + y * s;
  out[3] = y * x * k + z * s; out[4] = c + y * y * k; out[5] = y * z * k - x * s;
  out[6] = z * x * k - y * s; out[7] = z * y * k + x * s; out[8] = c + z * z * k;
}

/**
 * Row-major 3x3 rotation of a tumble at a client cycle, written into out[0..8]; no allocation. With `wobble` the roll
 * about the axis is followed by a roll about an axis square to it, so the item turns on two axes.
 */
export function tumbleAt(t: Tumble, cycle: number, out: number[] | Float32Array): void {
  const a = (2 * Math.PI * t.speed * cycle) / 2048;
  if (!t.wobble) { axisAngle(t.x, t.y, t.z, a, out); return; }
  axisAngle(t.x, t.y, t.z, a, rotA);
  // The square axis: the main axis crossed with up, or with right when it is nearly up.
  let wx = t.z, wy = 0, wz = -t.x;
  if (Math.abs(t.y) > 0.8) { wx = 0; wy = -t.z; wz = t.y; }
  const wl = Math.hypot(wx, wy, wz) || 1;
  axisAngle(wx / wl, wy / wl, wz / wl, a * t.wobble, rotB);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) out[r * 3 + c] = rotB[r * 3]! * rotA[c]! + rotB[r * 3 + 1]! * rotA[3 + c]! + rotB[r * 3 + 2]! * rotA[6 + c]!;
  }
}

export interface Bob {
  /** Units up and down. */
  readonly amp: number;
  /** Cycles per bob. */
  readonly period: number;
  readonly phase: number;
}

/** Height offset (units, up positive) of a hover at a client cycle. */
export const bobAt = (b: Bob, cycle: number): number => Math.sin(2 * Math.PI * (b.phase + cycle / b.period)) * b.amp;

export interface Drop {
  /** Where it is thrown from: world tiles (fractional) and height in units. */
  readonly x: number;
  readonly y: number;
  readonly height: number;
  /** Client cycle of the throw. */
  readonly start: number;
}

/**
 * A thrown item: out = [x, y (world tiles), height (units)] at `cycle`. It flies from the drop's point to
 * (tx, ty) at `rest` height in LOOT.fall cycles along an arc of `arc` units, then bounces once. Returns false
 * before the throw.
 */
export function dropAt(d: Drop, tx: number, ty: number, rest: number, arc: number, cycle: number, out: number[]): boolean {
  const c = cycle - d.start;
  if (c < 0) return false;
  const t = Math.min(1, c / LOOT.fall);
  // Ease so it leaves fast and the last stretch is the fall.
  const e = 1 - (1 - t) * (1 - t) * 0.6 - 0.4 * (1 - t);
  out[0] = d.x + (tx - d.x) * e;
  out[1] = d.y + (ty - d.y) * e;
  let h = d.height + (rest - d.height) * t * t + arc * 4 * t * (1 - t);
  if (c > LOOT.fall) {
    const b = (c - LOOT.fall) / LOOT.bounce;
    if (b < 1) h = rest + Math.sin(Math.PI * b) * LOOT.bounceHeight * (1 - b);
    else h = rest;
  }
  out[2] = h;
  return true;
}

/** A model tint (the dynamic emitter's shape). */
export interface LootTint { readonly h: number; readonly s: number; readonly l: number; readonly amount: number }

/** The tint a beam colour (r, g, b 0..255) gives the item under it: its hue (0..63) a little, no lift (the item is not a light). */
export function beamTint(r: number, g: number, b: number): LootTint {
  return { h: hue64(r, g, b), s: -1, l: -1, amount: LOOT.tintAmount };
}

/** The cycle a dropped item has landed. */
export const landedAt = (d: Drop): number => d.start + LOOT.fall;
