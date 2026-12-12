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
  /** A beam's rise from nothing to full height, cycles. */
  rise: 36,
  /** Beam height and half width in units, per world tile of scene scale. */
  beamHeight: 700,
  beamHalf: 28,
  /** Brightness at the base (alpha of the beam's vertices). */
  beamGain: 0.9,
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

/** The cycle a dropped item has landed and its beam may rise. */
export const landedAt = (d: Drop): number => d.start + LOOT.fall;
