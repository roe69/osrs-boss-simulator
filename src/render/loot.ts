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
  /** A rarity glow's swell from nothing to full size, cycles. */
  rise: 36,
  /** The halo round the item: radius in units per 128 of item scale (about one item height), peak brightness. */
  haloRadius: 56,
  haloGain: 1,
  /** The light pool on the floor under the item: radius, peak brightness, and the height (units per scale) that fades it out. */
  poolRadius: 84,
  poolGain: 0.9,
  poolReach: 170,
  /** The halo stands this far (units per 128 of scale) behind the item, away from the eye; the pool floats this far over the floor. */
  haloBack: 48,
  poolLift: 24,
  /** The glow slides this far (units per 128 of scale) toward the eye along each corner's ray: terrain never cuts it, a model in front of it still hides it. */
  pull: 120,
  /** Share (of 128) the item under a beam is pulled toward the beam's hue and lifted toward `tintLight` lightness. */
  tintAmount: 20,
  tintLight: 100,
} as const;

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
}

/** The point (world tiles) on the circle at a client cycle, written into out[0..1]. */
export function orbitAt(o: Orbit, cycle: number, out: number[]): void {
  const a = 2 * Math.PI * (o.phase + cycle / o.period);
  out[0] = o.x + Math.cos(a) * o.radius;
  out[1] = o.y + Math.sin(a) * o.radius;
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

/** The tint a beam colour (r, g, b 0..255) gives the item under it: its hue (0..63) a little, and a lift. */
export function beamTint(r: number, g: number, b: number): LootTint {
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let hue = 0;
  if (d > 0) {
    if (mx === r) hue = ((g - b) / d + 6) % 6;
    else if (mx === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
  }
  return { h: Math.min(63, Math.round((hue / 6) * 64)), s: -1, l: LOOT.tintLight, amount: LOOT.tintAmount };
}

/** The cycle a dropped item has landed and its glow may swell. */
export const landedAt = (d: Drop): number => d.start + LOOT.fall;
