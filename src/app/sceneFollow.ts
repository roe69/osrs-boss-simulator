// Embed scene follow camera (docs/embed.md "Follow camera"), pure: the scene's `follow` field, its check, and the
// critically damped spring the camera eases after its target with. The framing itself is `followView` in ring.ts.

/**
 * The stage's camera (fit=front) tracks some of the scene's actors: it keeps their bodies framed where they stand, with
 * `margin` of the stage clear round them, at the scene's pitch and the stage's view angle.
 */
export interface SceneFollow {
  /** Scene actor ids, 1..8; 'boss' = the front boss as it stands on its slot (none on an empty stage). */
  readonly actors: readonly string[];
  /** Share of the stage's width and height kept clear on each side of them (0..0.4); default FOLLOW.margin. */
  readonly margin?: number;
  /**
   * The tallest followed actor's drawn height as shares of the stage's height, [smallest, largest]: the camera never
   * comes closer than the largest; it goes further than the smallest only when their bodies would not fit even with
   * no margin. Default FOLLOW.size.
   */
  readonly size?: readonly [number, number];
  /** Spotanims and tile markers within this many tiles of a followed actor's footprint are kept in view too (0..8); default 0. */
  readonly marks?: number;
}

/**
 * Defaults, spring rates (1/s; critically damped, so no overshoot) for the pan and the zoom (slower, so it breathes
 * less), and how many ticks ahead and back the framing takes in (the scene is known ahead, so the camera sets off with
 * a move, not after it, and holds a moment before closing in). Own values, by eye.
 */
export const FOLLOW = { margin: 0.12, size: [0.2, 0.5] as readonly [number, number], omega: 2.6, zoomOmega: 1.6, lead: 2, trail: 2, actors: 8, marks: 8 } as const;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const share = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/** The first problem with a scene's `follow`, or null. `isActor` says whether an id names a scene actor. */
export function followError(f: unknown, fixed: boolean, isActor: (id: string) => boolean): string | null {
  if (fixed) return 'follow: not for a fixed scene';
  if (!isObj(f) || Object.keys(f).some((k) => !['actors', 'margin', 'size', 'marks'].includes(k))) return 'follow: { actors, margin?, size?, marks? }';
  const a = f.actors;
  if (!(Array.isArray(a) && a.length >= 1 && a.length <= FOLLOW.actors && a.every((id) => typeof id === 'string' && (id === 'boss' || isActor(id))))) {
    return `follow: actors is 1..${FOLLOW.actors} scene actor ids`;
  }
  if (f.margin !== undefined && !share(f.margin, 0, 0.4)) return 'follow: margin is 0..0.4';
  const s = f.size;
  if (s !== undefined && !(Array.isArray(s) && s.length === 2 && share(s[0], 0.02, 1) && share(s[1], 0.02, 1) && s[0] <= s[1])) return 'follow: size is [smallest, largest] shares 0.02..1';
  if (f.marks !== undefined && !(Number.isInteger(f.marks) && (f.marks as number) >= 0 && (f.marks as number) <= FOLLOW.marks)) return `follow: marks is 0..${FOLLOW.marks} tiles`;
  return null;
}

/** A followed camera's state: focus offset (units across, toward the viewer), log distance, lens shift; each with its rate. */
export interface FollowState {
  x: number;
  z: number;
  logD: number;
  shiftX: number;
  shiftY: number;
  readonly v: { x: number; z: number; logD: number; shiftX: number; shiftY: number };
}

/** What a follow eases toward: followView's result. */
export interface FollowTarget {
  readonly x: number;
  readonly z: number;
  readonly distance: number;
  readonly shiftX: number;
  readonly shiftY: number;
}

/**
 * The target between this tick's framing `a` and the next tick's `b`, `k` (0..1) of the way through the tick: framed
 * once a tick, a target stepping on each tick boundary kicked the eased camera there (a pulse at the game's tick rate).
 */
export function followBlend(a: FollowTarget, b: FollowTarget, k: number): FollowTarget {
  const t = Math.min(Math.max(k, 0), 1), at = (p: number, q: number): number => p + (q - p) * t;
  return { x: at(a.x, b.x), z: at(a.z, b.z), distance: Math.exp(at(Math.log(a.distance), Math.log(b.distance))), shiftX: at(a.shiftX, b.shiftX), shiftY: at(a.shiftY, b.shiftY) };
}

/** A state standing still on `t`. */
export function followAt(t: FollowTarget): FollowState {
  return { x: t.x, z: t.z, logD: Math.log(t.distance), shiftX: t.shiftX, shiftY: t.shiftY, v: { x: 0, z: 0, logD: 0, shiftX: 0, shiftY: 0 } };
}

/** One critically damped step of `dt` seconds toward `target` at `omega` (exact for a target that holds still): [value, rate]. */
export function damp(x: number, v: number, target: number, omega: number, dt: number): [number, number] {
  const y = x - target, e = Math.exp(-omega * dt), c = v + omega * y;
  return [target + (y + c * dt) * e, (v - omega * c * dt) * e];
}

/** Eases `s` after `t` over `dt` seconds (FOLLOW.omega; the distance in log steps at FOLLOW.zoomOmega). */
export function followStep(s: FollowState, t: FollowTarget, dt: number): void {
  const k = Math.min(Math.max(dt, 0), 0.25);
  [s.x, s.v.x] = damp(s.x, s.v.x, t.x, FOLLOW.omega, k);
  [s.z, s.v.z] = damp(s.z, s.v.z, t.z, FOLLOW.omega, k);
  [s.shiftX, s.v.shiftX] = damp(s.shiftX, s.v.shiftX, t.shiftX, FOLLOW.omega, k);
  [s.shiftY, s.v.shiftY] = damp(s.shiftY, s.v.shiftY, t.shiftY, FOLLOW.zoomOmega, k);
  [s.logD, s.v.logD] = damp(s.logD, s.v.logD, Math.log(t.distance), FOLLOW.zoomOmega, k);
}

