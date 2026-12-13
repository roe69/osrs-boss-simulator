// Boss select ring (docs/ux.md 2), pure: every boss stands on one ring in the void, facing outward, and the camera
// looks in at the front of it from outside. Layout (each boss's place and facing from its bounding cylinder), the
// ring's turn (steps and jumps, eased to rest; nothing drags it) on a continuous slot coordinate u (slot i at u = i, the next one
// to the right on screen), and the camera for any u (each boss's own fit, blended between neighbours). Times in ms,
// so it runs the same at any frame rate. Own values throughout.

import { JAU14, TILE_UNITS } from '../shared';
import { OrbitCamera, PITCH_MAX, PITCH_MIN, toView } from '../render/camera';
import { cos14, sin14 } from '../render/trig';
import type { LobbyExtent, Rect } from './lobby';

export const RING = {
  /** Clear space between two neighbours' cylinders, units (it also covers rounding each one to its tile grid). */
  gap: 252,
  /** Extra space between the last boss of a group and the first of the next, units. */
  groupGap: 364,
  /** Settle spring rate, 1/s (critically damped: no overshoot). */
  omega: 9,
  /** A jump of more than this many bosses fades the ring out, cuts most of the way and fades it back in. */
  farJump: 3,
  fadeOutMs: 140,
  fadeInMs: 260,
  /** The cut lands this many bosses short of the target, so the arrival still turns. */
  warpLead: 0.7,
  /** Settled: this close to the target slot and slower than this. */
  settleU: 0.002,
  settleV: 0.02,
} as const;

/** One boss to place: its id, group, footprint size (tiles) and cylinder radius (units). */
export interface RingEntry {
  readonly id: string;
  readonly group: string;
  readonly size: number;
  readonly radius: number;
}

/** A boss's place on the ring. */
export interface RingSlot {
  readonly id: string;
  readonly group: string;
  /** SW tile of its footprint. */
  readonly tile: { readonly x: number; readonly y: number };
  /** Footprint centre, world tiles. */
  readonly cx: number;
  readonly cy: number;
  /** Ring angle of that centre, radians (0 = south of the ring's centre; the next slot is at a smaller angle). */
  readonly angle: number;
  /** Distance of that centre from the ring's centre, tiles. */
  readonly dist: number;
  /** Facing outward, JAU11 (0 south, 512 west, 1024 north, 1536 east). */
  readonly orientation: number;
}

export interface RingLayout {
  readonly slots: readonly RingSlot[];
  /** Ring centre, world tiles. */
  readonly cx: number;
  readonly cy: number;
  /** Radius the ideal centres sit on, tiles. */
  readonly radius: number;
  /** First slot of each group, in order. */
  readonly groupStarts: readonly number[];
}

const TAU = 2 * Math.PI;
/** Outward unit vector (x east, y north) at a ring angle: the facing of a boss standing there. */
const outward = (a: number): [number, number] => [-Math.sin(a), -Math.cos(a)];

/**
 * Places the entries round (cx, cy) in order, the next one at a smaller angle: neighbouring centres are at least
 * their two radii plus RING.gap apart (plus RING.groupGap where the group changes), the ring closed. Each
 * footprint is rounded to whole tiles and faces straight out from the centre.
 */
export function ringLayout(entries: readonly RingEntry[], cx: number, cy: number): RingLayout {
  const n = entries.length;
  const chord = entries.map((e, i) => {
    const next = entries[(i + 1) % n]!;
    return e.radius + next.radius + RING.gap + (n > 1 && next.group !== e.group ? RING.groupGap : 0);
  });
  // Ring radius (units) whose chords close the circle: the angle sum falls as the radius grows.
  const sum = (r: number): number => chord.reduce((a, c) => a + 2 * Math.asin(Math.min(1, c / (2 * r))), 0);
  let lo = Math.max(1, ...chord.map((c) => c / 2)), hi = Math.max(lo, chord.reduce((a, c) => a + c, 0));
  if (n > 1 && sum(lo) > TAU) {
    for (let k = 0; k < 80; k++) {
      const mid = (lo + hi) / 2;
      if (sum(mid) > TAU) lo = mid;
      else hi = mid;
    }
  }
  const R = n > 1 ? hi : (entries[0]?.radius ?? 0) + RING.gap;
  let a = 0;
  const slots: RingSlot[] = entries.map((e, i) => {
    const [ox, oy] = outward(a);
    const ix = cx + (ox * R) / TILE_UNITS, iy = cy + (oy * R) / TILE_UNITS;
    const tile = { x: Math.round(ix - e.size / 2), y: Math.round(iy - e.size / 2) };
    const x = tile.x + e.size / 2, y = tile.y + e.size / 2;
    const angle = Math.atan2(-(x - cx), -(y - cy));
    a -= 2 * Math.asin(Math.min(1, chord[i]! / (2 * R)));
    return {
      id: e.id, group: e.group, tile, cx: x, cy: y, angle, dist: Math.hypot(x - cx, y - cy),
      orientation: ((Math.round((angle * 1024) / Math.PI) % 2048) + 2048) % 2048,
    };
  });
  const groupStarts = slots.flatMap((s, i) => (i === 0 || slots[i - 1]!.group !== s.group ? [i] : []));
  return { slots, cx, cy, radius: R / TILE_UNITS, groupStarts };
}

/** Slot index of u (nearest, wrapped). */
export function slotOf(u: number, n: number): number {
  return n > 0 ? ((Math.round(u) % n) + n) % n : 0;
}

/**
 * Ring angle (radians, unwrapped) and distance (tiles) at u: slot i at u = i, linear between neighbours, one
 * full turn (-2 pi) per n slots.
 */
export function ringPoint(l: RingLayout, u: number): { angle: number; dist: number } {
  const n = l.slots.length;
  if (n === 0) return { angle: 0, dist: 0 };
  const k = Math.floor(u), t = u - k, i = ((k % n) + n) % n, turns = Math.floor(k / n);
  const s = l.slots[i]!, nx = l.slots[(i + 1) % n]!;
  let b = nx.angle;
  while (b >= s.angle) b -= TAU;
  return { angle: s.angle + (b - s.angle) * t - TAU * turns, dist: s.dist + (nx.dist - s.dist) * t };
}

/** The camera's focus at u: the point on the ring there, world tiles. */
export function ringFocus(l: RingLayout, u: number): { x: number; y: number } {
  const p = ringPoint(l, u), [ox, oy] = outward(p.angle);
  return { x: l.cx + ox * p.dist, y: l.cy + oy * p.dist };
}

/**
 * Embed fixed scene: the carry that draws a scene placed in front of slot `origin` in front of the camera's focus
 * at u instead (moved to the focus, turned by the ring angle between them). Identity at u = origin.
 */
export function sceneCarry(l: RingLayout, origin: number, u: number): { from: { x: number; y: number }; to: { x: number; y: number }; turn: number } {
  const s = l.slots[origin]!;
  return { from: { x: s.cx, y: s.cy }, to: ringFocus(l, u), turn: ringPoint(l, u).angle - s.angle };
}

/** Camera yaw (JAU14) that looks in at the ring from outside at a ring angle: straight at a boss's front. */
export function yawAt(angle: number): number {
  return ((Math.round((-angle * JAU14) / TAU) % JAU14) + JAU14) % JAU14;
}

/** Camera yaw at u: straight in at the ring there. */
export function cameraYaw(l: RingLayout, u: number): number {
  return yawAt(ringPoint(l, u).angle);
}

/** Neighbours drawn each side of the front boss; the next one out is fully transparent, the rest not drawn. */
export const RING_REACH = 3;

/** Ring distance (slots) from u to slot i, the short way round. */
export function slotDistance(i: number, u: number, n: number): number {
  const d = (((i - u) % n) + n) % n;
  return Math.min(d, n - d);
}

/** Opacity of a slot at ring distance d: 1 at the front, linear to 0 at RING_REACH + 1. */
export const slotOpacity = (d: number): number => Math.max(0, 1 - d / (RING_REACH + 1));

/**
 * The slots drawn at u, the only ones put in the frame (mirror images too): those with opacity above 0, i.e. within
 * RING_REACH + 1 slots of u. `out` is filled in place (index, opacity), nearest first.
 */
export function drawnSlots(n: number, u: number, out: { index: number; opacity: number }[] = []): { index: number; opacity: number }[] {
  out.length = 0;
  for (let i = 0; i < n; i++) {
    const o = slotOpacity(slotDistance(i, u, n));
    if (o > 0) out.push({ index: i, opacity: o });
  }
  out.sort((a, b) => b.opacity - a.opacity);
  return out;
}

/**
 * The spotlight at u: the two slots either side of it and their weights (eased, summing to 1), written into `out`
 * as [slot a, weight a, slot b, weight b]. At rest on a slot it is that slot at 1; a step hands the light from the
 * old front boss to the new one as the ring turns (a far jump's cut moves it under the fade).
 */
export function spotlights(n: number, u: number, out: Float64Array): Float64Array {
  if (n <= 0) {
    out[0] = -1; out[1] = 0; out[2] = -1; out[3] = 0;
    return out;
  }
  const k = Math.floor(u), w = ease(u - k);
  out[0] = ((k % n) + n) % n;
  out[1] = 1 - w;
  out[2] = (((k + 1) % n) + n) % n;
  out[3] = n > 1 ? w : 0;
  return out;
}

/** The slot an Up / Down key goes to: the first of the previous / next group (Up from inside a group: its first). */
export function groupStep(l: RingLayout, index: number, dir: -1 | 1): number {
  const g = l.groupStarts;
  if (g.length === 0) return index;
  let cur = 0;
  for (let k = 0; k < g.length; k++) if (g[k]! <= index) cur = k;
  if (dir < 0 && index !== g[cur]) return g[cur]!;
  return g[(cur + dir + g.length) % g.length]!;
}

// ---- turning ----

export interface RingTurn {
  /** Position on the ring (slots, unwrapped). */
  readonly u: number;
  /** Speed, slots per second. */
  readonly speed: number;
  /** The slot it is turning to, wrapped. */
  readonly target: number;
  /** At rest on a slot (not moving, not fading). */
  readonly settled: boolean;
  /** Ring opacity 0..1 (below 1 during a far jump). */
  readonly opacity: number;
  /** Turn `delta` bosses from where it is heading (repeated steps add up). */
  step(delta: number, now: number): void;
  /** Turn to a slot the short way round; a far one fades through. */
  jump(index: number, now: number): void;
  /** Be at a slot at once, at rest, no turn or fade (the stage embed's solo swap, while the stage is empty). */
  cut(index: number, now: number): void;
  /** Advance to `now`. */
  update(now: number): void;
}

/** A ring of `n` slots resting on `start`; `fadeIn`: it starts hidden and fades in (entering the screen). */
export function createRingTurn(n: number, start = 0, now = 0, fadeIn = false): RingTurn {
  let u = start, v = 0, T = start, last = now;
  // Fade-through jump: 'out' fades to 0, then cuts close to the target; 'in' fades back.
  let warp: 'out' | 'in' | null = fadeIn ? 'in' : null, level = fadeIn ? 0 : 1, dest = start;
  /** Nearest unwrapped u of a slot index. */
  const near = (i: number): number => i + n * Math.round((u - i) / n);
  const advance = (t: number): void => {
    const dt = Math.max(0, t - last) / 1000;
    last = t;
    if (warp === 'out') {
      level -= (dt * 1000) / RING.fadeOutMs;
      if (level <= 0) {
        level = 0;
        warp = 'in';
        u = dest - Math.sign(dest - u) * RING.warpLead;
        v = 0;
      }
    } else if (warp === 'in') {
      level += (dt * 1000) / RING.fadeInMs;
      if (level >= 1) {
        level = 1;
        warp = null;
      }
    }
    // Holds still while it fades out (a turn there would smear the models).
    if (warp === 'out') return;
    const w = RING.omega, e = Math.exp(-w * dt), x = u - T;
    u = T + (x + (v + w * x) * dt) * e;
    v = (v - w * (v + w * x) * dt) * e;
    if (Math.abs(u - T) < RING.settleU && Math.abs(v) < RING.settleV) {
      u = T;
      v = 0;
    }
  };
  return {
    get u() { return u; },
    get speed() { return v; },
    get target() { return n > 0 ? ((Math.round(T) % n) + n) % n : 0; },
    get settled() { return !warp && u === T && v === 0; },
    get opacity() { return level; },
    step(delta, t) {
      advance(t);
      T = Math.round(T) + delta;
      // Mid fade-out the cut lands by the new target instead.
      if (warp === 'out') dest = T;
    },
    jump(index, t) {
      advance(t);
      if (n === 0) return;
      const to = near(index);
      if (Math.abs(to - u) > RING.farJump) {
        warp = 'out';
        dest = to;
      }
      T = to;
    },
    cut(index, t) {
      advance(t);
      if (n === 0) return;
      u = T = near(index);
      v = 0;
      warp = null;
      level = 1;
    },
    update: advance,
  };
}

// ---- camera ----

/** The lens on the ring: one zoom (clientscript value) for every boss; the fit moves the camera instead. */
export const RING_ZOOM = 520;
/** Share of the stage's limiting side the front boss's cylinder fills. */
export const RING_FILL = 0.5;
/** The ring's one camera pitch (JAU14): stepping between bosses never tilts or zooms the view. */
export const RING_PITCH = 1450;
/** Share of the stage the envelope of every boss fills at the ring's one camera distance (the biggest boss's size). */
export const RING_ENVELOPE_FILL = 0.8;
/** The cylinder holding every boss's stand cylinder: the ring's camera is fitted to it once, not per boss. */
export function ringEnvelope(extents: readonly LobbyExtent[]): LobbyExtent {
  return { radius: Math.max(1, ...extents.map((e) => e.radius)), top: Math.max(1, ...extents.map((e) => e.top)) };
}
/** Least share of its stand-only screen size a boss keeps when its showcase seqs widen the fit. */
export const SWING_MIN_SCALE = 0.75;
/** Camera distance range (eye to focus), units: wide enough that every boss reaches RING_FILL (ring.test.ts). */
export const RING_DISTANCE = { min: 800, max: 14000 } as const;

/**
 * Pitch per boss from its stand cylinder's shape (top / radius): `tall` and over from `low` (a view from low down),
 * `flat` and under from `high`, log-linear between; an encounter's override wins. Within the vanilla limits.
 */
export const PITCH = { low: 1150, high: 1800, tall: 2.4, flat: 0.8 } as const;

export function ringPitch(e: LobbyExtent, override?: number): number {
  const aspect = e.top / Math.max(1, e.radius);
  const t = Math.min(1, Math.max(0, Math.log(aspect / PITCH.flat) / Math.log(PITCH.tall / PITCH.flat)));
  const p = override ?? Math.round(PITCH.high + (PITCH.low - PITCH.high) * t);
  return Math.min(PITCH_MAX, Math.max(PITCH_MIN, p));
}

/** Points per circle when projecting the cylinder (its polygon is widened to circumscribe the circle). */
export const CYLINDER_SEGMENTS = 64;

/**
 * Screen box (CSS px, no lens shift) of the cylinder at a pitch, eye distance and viewport, the focus the
 * renderer's (50 units above the feet, on the axis). The camera orbits that axis, so this is the same at every yaw.
 */
export function cylinderBox(e: LobbyExtent, pitch: number, distance: number, w: number, h: number, zoom = RING_ZOOM): Rect {
  return partsBox([{ x: 0, z: 0, radius: e.radius, top: e.top }], pitch, distance, w, h, zoom);
}

/** A standing cylinder at (x, z) units from the front slot's axis, seen from its front: x to the viewer's right, z toward the viewer. */
export interface FitPart extends LobbyExtent {
  readonly x: number;
  readonly z: number;
  /** A spot something only passes through (a scene actor's move target): kept in view, but the view is not centred on it. */
  readonly loose?: boolean;
  /** A scene player standing there (frontView's `capActors`). */
  readonly actor?: boolean;
  /** A tile a scene marks (its `marks`): fitted only on a tall stage (frontView's `tall`). */
  readonly mark?: boolean;
  /** A scene's `frame` tile on a tall stage: fitted, not centred on. */
  readonly frame?: boolean;
  /** A framed scene's prop on a tall stage: centred on, not fitted. */
  readonly aim?: boolean;
}

/** Depth (units) a point must be in front of the eye to count in partsBox (the renderer's near limit). */
const NEAR = 50;
const SEGMENT_COS = Array.from({ length: CYLINDER_SEGMENTS }, (_, i) => Math.cos((i / CYLINDER_SEGMENTS) * TAU));
const SEGMENT_SIN = Array.from({ length: CYLINDER_SEGMENTS }, (_, i) => Math.sin((i / CYLINDER_SEGMENTS) * TAU));

/**
 * Screen box (CSS px, no lens shift) of several cylinders, the camera looking straight in at the axis (yaw 0 = from
 * the south). Each side line is clipped at NEAR, so a tall neighbour reaching over a low camera is boxed by the part
 * in front of it; nothing in front = an empty box at the origin.
 */
export function partsBox(parts: readonly FitPart[], pitch: number, distance: number, w: number, h: number, zoom = RING_ZOOM): Rect {
  const cam = new OrbitCamera();
  cam.pitch = pitch;
  cam.zoom = zoom;
  cam.distance = distance;
  cam.setFocus({ x: 0, y: -50, z: 0 });
  const v = cam.view(w, h);
  // toView's transform with its sines taken once (the fits call this thousands of times a tick on a follow camera).
  const sy = sin14(v.yaw), cy = cos14(v.yaw), sp = sin14(v.pitch), cp = cos14(v.pitch);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (vx: number, vy: number, d: number): void => {
    const px = v.cx + (vx * v.scale) / d, py = v.cy + (vy * v.scale) / d;
    x0 = Math.min(x0, px), y0 = Math.min(y0, py), x1 = Math.max(x1, px), y1 = Math.max(y1, py);
  };
  for (const p of parts) {
    const r = p.radius / Math.cos(Math.PI / CYLINDER_SEGMENTS);
    for (let i = 0; i < CYLINDER_SEGMENTS; i++) {
      // The eye is south (-z) of the focus at yaw 0, so "toward the viewer" is -z.
      const x = p.x + SEGMENT_COS[i]! * r, z = -p.z + SEGMENT_SIN[i]! * r;
      const dx = x - v.eyeX, dz = z - v.eyeZ, yz = dz * cy - dx * sy, vx = dx * cy + dz * sy;
      const dyl = 0 - v.eyeY, dyh = -p.top - v.eyeY;
      const yl = dyl * cp - yz * sp, dl = yz * cp + dyl * sp;
      const yh = dyh * cp - yz * sp, dh = yz * cp + dyh * sp;
      if (dl >= NEAR) add(vx, yl, dl);
      if (dh >= NEAR) add(vx, yh, dh);
      if ((dl >= NEAR) !== (dh >= NEAR)) {
        const k = (NEAR - dl) / (dh - dl);
        add(vx, yl + (yh - yl) * k, NEAR);
      }
    }
  }
  return x0 <= x1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}

/**
 * Stage embed `fit=front` size rule, shares of the stage (own values, by eye): the front model's drawn height is
 * `height` of the stage's height, unless its width would pass `width` of the stage's width (then it is that wide);
 * with a scene the model and its props together stay inside `parts` of each side, and a scene's player is at most
 * `actor` of the height (beside a boss not much taller than a player the camera stands further back).
 */
export const FRONT_FIT = { height: 0.55, width: 0.7, parts: 0.9, actor: 0.3 } as const;
/** fit=front camera distance range: nearer than the ring's, so a small npc still reaches FRONT_FIT. */
export const FRONT_DISTANCE = { min: 300, max: RING_DISTANCE.max } as const;

/**
 * Where a slot's drawn model sits inside its stand cylinder's screen box, as shares of that box (x0 left, y0 top;
 * 0..1). The cylinder covers every frame of the stand seq and is loose round most models (Kree'arra's model is about
 * half its height); measured once on the drawn model (main.ts measureModels). WHOLE_BOX = the cylinder itself.
 */
export interface ModelInBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}
export const WHOLE_BOX: ModelInBox = { x0: 0, y0: 0, x1: 1, y1: 1 };

/** The part of a box `m` covers. */
export const subBox = (b: Rect, m: ModelInBox): Rect => ({ x: b.x + b.w * m.x0, y: b.y + b.h * m.y0, w: b.w * (m.x1 - m.x0), h: b.h * (m.y1 - m.y0) });

const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/**
 * The front slot's model box (`model` of its cylinder's box), the box of it with its props (`all`) and with only the
 * props that stay put (`core`: no `loose` ones), and the middle of the ground those stand on (`ground`, a point),
 * at a distance. Screen px, no lens shift.
 */
export function frontBoxes(parts: readonly FitPart[], pitch: number, distance: number, w: number, h: number, model: ModelInBox = WHOLE_BOX): { model: Rect; all: Rect; core: Rect; ground: Rect } {
  const m = subBox(partsBox(parts.slice(0, 1), pitch, distance, w, h), model);
  const rest = parts.slice(1), fixed = rest.filter((p) => !p.loose);
  const all = rest.length ? union(m, partsBox(rest, pitch, distance, w, h)) : m;
  // The middle of the ground the slot and those props stand on, seen from the camera: a box of the drawn props would
  // put it off centre (a far-off prop on a near row draws wider, a tall one leans out from the middle of the view).
  let ground = m;
  if (fixed.length) {
    // The slot's own span across is its drawn model's share of the stand cylinder (loose round most models).
    const p0 = parts[0]!;
    const x0 = Math.min(p0.x + p0.radius * (2 * model.x0 - 1), ...fixed.map((p) => p.x - p.radius));
    const x1 = Math.max(p0.x + p0.radius * (2 * model.x1 - 1), ...fixed.map((p) => p.x + p.radius));
    const on = [p0, ...fixed];
    const z0 = Math.min(...on.map((p) => p.z - p.radius)), z1 = Math.max(...on.map((p) => p.z + p.radius));
    const c = partsBox([{ x: (x0 + x1) / 2, z: (z0 + z1) / 2, radius: 0.5, top: 0 }], pitch, distance, w, h);
    ground = { x: c.x + c.w / 2, y: m.y, w: 0, h: 0 };
  }
  return { model: m, all, core: fixed.length === rest.length ? all : fixed.length ? union(m, partsBox(fixed, pitch, distance, w, h)) : m, ground };
}

/** One axis of the lens shift: centres the span [c0, c0 + cs] in the stage span [s0, s0 + ss] with [a0, a0 + as] still inside it (a wider one is centred itself). */
const centred = (s0: number, ss: number, c0: number, cs: number, a0: number, as: number): number => {
  if (as >= ss) return s0 + ss / 2 - (a0 + as / 2);
  return Math.min(s0 + ss - (a0 + as), Math.max(s0 - a0, s0 + ss / 2 - (c0 + cs / 2)));
};

/**
 * A slot's own camera for `fit=front`: its parts (its stand cylinder, then any scene props) at its pitch, the
 * nearest distance at which the model box keeps FRONT_FIT (height share, width cap, props inside `parts`), within
 * FRONT_DISTANCE; the lens shift centres the model and the props that stay put on the stage, the `loose` ones still
 * inside it. Fitted by height, not by the limiting
 * side, so a wide stage and a tall one draw the boss at the same share of the height. `tall` (a tall stage, main.ts
 * TALL_ASPECT or the host's sim:tall): the tiles a scene marks are fitted too (off, they are left out), and the
 * view is centred on the scene's own props, the slot's model with them unless it is the empty stage's stand-in
 * (`stand`), not on its frame: a frame fits the size, and its empty near rows sat the players high.
 */
export function frontView(
  given: readonly FitPart[], pitch: number, stage: Rect, w: number, h: number, model: ModelInBox = WHOLE_BOX, capActors = false,
  tall?: { readonly stand: boolean },
): RingView {
  const parts = given.filter((p) => !p.aim && (tall || !p.mark));
  // A scene's players beside a small boss: each stays under FRONT_FIT.actor where it stands.
  const actors = capActors ? parts.slice(1).filter((p) => p.actor) : [];
  const over = (d: number): number => {
    const b = frontBoxes(parts, pitch, d, w, h, model);
    let tall = 0;
    for (const a of actors) tall = Math.max(tall, partsBox([a], pitch, d, w, h).h);
    return Math.max(
      b.model.h / (FRONT_FIT.height * stage.h), b.model.w / (FRONT_FIT.width * stage.w),
      b.all.w / (FRONT_FIT.parts * stage.w), b.all.h / (FRONT_FIT.parts * stage.h),
      tall / (FRONT_FIT.actor * stage.h),
    );
  };
  let lo = 30, hi = 60000;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (over(mid) > 1) lo = mid;
    else hi = mid;
  }
  const distance = Math.min(FRONT_DISTANCE.max, Math.max(FRONT_DISTANCE.min, hi));
  const { all, core, ground } = frontBoxes(parts, pitch, distance, w, h, model);
  const scene = tall ? given.slice(1).filter((p) => !p.loose && !p.frame) : [];
  if (scene.length) {
    const g = tall!.stand ? frontBoxes(scene, pitch, distance, w, h) : frontBoxes([parts[0]!, ...scene], pitch, distance, w, h, model);
    return { pitch, distance, shiftX: centred(stage.x, stage.w, g.ground.x, g.ground.w, all.x, all.w), shiftY: centred(stage.y, stage.h, g.core.y, g.core.h, all.y, all.h) };
  }
  // Across, the props are centred by where they stand: seen from close, a tall prop off to one side leans out from
  // the middle of the view, and centring its whole box set the players a tile or more toward the other side.
  return { pitch, distance, shiftX: centred(stage.x, stage.w, ground.x, ground.w, all.x, all.w), shiftY: centred(stage.y, stage.h, core.y, core.h, all.y, all.h) };
}

/**
 * A scene follow camera's framing (docs/embed.md "Follow camera"): `parts` are the followed actors' bodies (units
 * from the slot's axis, as sceneProps). The focus moves to the middle of the ground they stand on (`x` across, `z`
 * toward the viewer), so the view angle stays the stage's; the distance is the nearest at which their bodies keep
 * `margin` of the stage clear on every side, never nearer than the tallest drawn at `size[1]` of the stage's height
 * and further than `size[0]` only when they would not fit even with no margin (a body's height is its axis, feet to
 * top); the lens shift centres their bodies' box.
 */
export function followView(
  parts: readonly FitPart[], pitch: number, stage: Rect, w: number, h: number, margin: number, size: readonly [number, number],
): RingView & { readonly x: number; readonly z: number } {
  if (!parts.length) return { pitch, distance: FRONT_DISTANCE.max, shiftX: 0, shiftY: 0, x: 0, z: 0 };
  const x = (Math.min(...parts.map((p) => p.x - p.radius)) + Math.max(...parts.map((p) => p.x + p.radius))) / 2;
  const z = (Math.min(...parts.map((p) => p.z - p.radius)) + Math.max(...parts.map((p) => p.z + p.radius))) / 2;
  // Each distinct part once: it runs once a tick on the frame, and an actor standing still is the same part on every tick.
  const seen = new Set<string>(), at: FitPart[] = [];
  for (const p of parts) {
    const k = `${p.x},${p.z},${p.radius},${p.top}`;
    if (!seen.has(k)) seen.add(k), at.push({ ...p, x: p.x - x, z: p.z - z });
  }
  const box = (d: number): Rect => partsBox(at, pitch, d, w, h);
  // A body's drawn height: its axis from the feet to its top (the cylinder's rim would add its depth), clipped at NEAR.
  const lo = new Float64Array(3), hi = new Float64Array(3);
  const tall = (d: number): number => {
    const cam = new OrbitCamera();
    cam.pitch = pitch;
    cam.zoom = RING_ZOOM;
    cam.distance = d;
    cam.setFocus({ x: 0, y: -50, z: 0 });
    const v = cam.view(w, h);
    let most = 0;
    for (const p of at) {
      toView(v, p.x, 0, -p.z, lo);
      toView(v, p.x, -p.top, -p.z, hi);
      let [dl, dh] = [lo[2]!, hi[2]!];
      if (dl < NEAR && dh < NEAR) continue;
      let yl = lo[1]!, yh = hi[1]!;
      if (dl < NEAR) yl += (yh - yl) * ((NEAR - dl) / (dh - dl)), dl = NEAR;
      else if (dh < NEAR) yh += (yl - yh) * ((NEAR - dh) / (dl - dh)), dh = NEAR;
      most = Math.max(most, Math.abs((yl * v.scale) / dl - (yh * v.scale) / dh));
    }
    return most;
  };
  // The nearest distance at which `ok` holds (it holds from some distance outward), searched in log steps.
  const nearest = (ok: (d: number) => boolean): number => {
    let lo = Math.log(FRONT_DISTANCE.min), hi = Math.log(FRONT_DISTANCE.max);
    if (ok(Math.exp(lo))) return Math.exp(lo);
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2;
      if (ok(Math.exp(mid))) hi = mid;
      else lo = mid;
    }
    return Math.exp(hi);
  };
  const fits = (m: number) => (d: number): boolean => {
    const b = box(d);
    return b.w <= stage.w * (1 - 2 * m) && b.h <= stage.h * (1 - 2 * m);
  };
  const near = nearest((d) => tall(d) <= size[1] * stage.h);
  const far = nearest((d) => tall(d) <= size[0] * stage.h);
  const distance = Math.max(near, Math.min(nearest(fits(margin)), Math.max(far, nearest(fits(0)))));
  // Their drawn box centred: a pair apart in depth draws the near one further out from the focus than the far one,
  // so the ground middle alone sat a far boss and a near player off to the near one's side.
  const b = box(distance);
  return { pitch, distance, shiftX: stage.x + stage.w / 2 - (b.x + b.w / 2), shiftY: stage.y + stage.h / 2 - (b.y + b.h / 2), x, z };
}

/** fit=front: a neighbour whose drawn box covers more than `from` of the stage fades, gone at `to`. Own values. */
export const FRONT_CROWD = { from: 0.2, to: 0.3 } as const;

/**
 * fit=front: each neighbour's opacity factor (0..1) while the ring rests on slot f, `out[f][j]` (1 for the front
 * slot and for slots more than RING_REACH away): a close camera on a small boss can put a big neighbour's model
 * across a large part of the stage. A neighbour's box is its model box (`models[j]`, else its cylinder) seen
 * from slot f's view, its share of the stage area clipped to the stage.
 */
export function crowdFades(
  slots: readonly Pick<RingSlot, 'cx' | 'cy' | 'angle'>[], extents: readonly LobbyExtent[], models: readonly (ModelInBox | undefined)[],
  views: readonly RingView[], stage: Rect, w: number, h: number,
): number[][] {
  const n = slots.length;
  return slots.map((s, f) => {
    const row = new Array<number>(n).fill(1);
    const v = views[f];
    if (!v) return row;
    const [ox, oy] = outward(s.angle);
    for (let d = -RING_REACH; d <= RING_REACH; d++) {
      const j = (((f + d) % n) + n) % n;
      if (d === 0 || j === f) continue;
      const o = slots[j]!, e = extents[j]!;
      const dx = (o.cx - s.cx) * TILE_UNITS, dy = (o.cy - s.cy) * TILE_UNITS;
      // x to the viewer's right, z toward the viewer (the viewer is outside the ring, looking in).
      const part = { x: dx * -oy + dy * ox, z: dx * ox + dy * oy, radius: e.radius, top: e.top };
      const raw = subBox(partsBox([part], v.pitch, v.distance, w, h), models[j] ?? WHOLE_BOX);
      const x0 = Math.max(stage.x, raw.x + v.shiftX), x1 = Math.min(stage.x + stage.w, raw.x + raw.w + v.shiftX);
      const y0 = Math.max(stage.y, raw.y + v.shiftY), y1 = Math.min(stage.y + stage.h, raw.y + raw.h + v.shiftY);
      const cover = x1 > x0 && y1 > y0 ? ((x1 - x0) * (y1 - y0)) / (stage.w * stage.h) : 0;
      row[j] = Math.min(row[j]!, 1 - Math.min(1, Math.max(0, (cover - FRONT_CROWD.from) / (FRONT_CROWD.to - FRONT_CROWD.from))));
    }
    return row;
  });
}

/** A neighbour's fit=front fade at u: the two rest values either side, eased as the camera is. */
export function crowdAt(fades: readonly (readonly number[])[], u: number, j: number): number {
  const n = fades.length;
  if (n === 0) return 1;
  const k = Math.floor(u), t = ease(u - k);
  const a = fades[((k % n) + n) % n]![j] ?? 1, b = fades[(((k + 1) % n) + n) % n]![j] ?? 1;
  return a + (b - a) * t;
}

/** How the ring's camera is fitted: one camera for every slot (the boss select, the default) or each slot's own (embed `fit=front`). */
export type RingFit = 'ring' | 'front';

/** A slot the ring camera fits: its stand cylinder and pitch, and for `front` its scene props (FitPart, slot axis at 0). */
export interface FitSlot {
  readonly extent: LobbyExtent;
  readonly pitch: number;
  readonly props?: readonly FitPart[];
  /** `front`: where its drawn model sits in the cylinder's box (WHOLE_BOX until measured). */
  readonly model?: ModelInBox;
  /** `front`: the cylinder's place toward the viewer from the slot's axis, units (default 0, on the axis). */
  readonly z?: number;
  /** `front`: each `actor` prop (a scene player) is kept under FRONT_FIT.actor of the stage's height (a small boss is then drawn smaller than FRONT_FIT.height). */
  readonly capActors?: boolean;
  /** `front`: the stage is a tall one (frontView's `tall`; `stand` = the cylinder is the empty stage's stand-in). */
  readonly tall?: { readonly stand: boolean };
}

/**
 * The camera per slot. `ring`: one view on the envelope of every slot at RING_PITCH, the same for all, so stepping
 * between bosses never changes the zoom (`fill` = that envelope's share). `front`: each slot's own frontView.
 */
export function ringViews(fit: RingFit, slots: readonly FitSlot[], stage: Rect, w: number, h: number, fill = RING_ENVELOPE_FILL): RingView[] {
  if (fit === 'front') {
    return slots.map((s) => frontView([{ x: 0, z: s.z ?? 0, radius: s.extent.radius, top: s.extent.top }, ...(s.props ?? [])], s.pitch, stage, w, h, s.model, s.capActors, s.tall));
  }
  const all = ringEnvelope(slots.map((s) => s.extent));
  const view = ringView(all, all, RING_PITCH, stage, w, h, fill);
  return slots.map(() => view);
}

const fillOf = (b: Rect, stage: Rect): number => Math.max(b.w / stage.w, b.h / stage.h);

/** Eye distance at which the cylinder fills `fill` of the stage's limiting side (unclamped). */
export function fitDistance(e: LobbyExtent, pitch: number, stage: Rect, w: number, h: number, fill = RING_FILL): number {
  let lo = 60, hi = 60000;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (fillOf(cylinderBox(e, pitch, mid, w, h), stage) > fill) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** One boss's camera: pitch (JAU14), eye distance (units) and the lens shift (CSS px) that centres it on the stage. */
export interface RingView {
  readonly pitch: number;
  readonly distance: number;
  readonly shiftX: number;
  readonly shiftY: number;
}

/**
 * A boss's camera at a viewport: fitted to `swing` (its stand pose and showcase seqs) to `fill` of the stage but
 * never farther than its stand-only fit over SWING_MIN_SCALE (a longer swing overflows instead), within `range`;
 * the lens shift centres the swing cylinder on the stage. Portrait cards pass their own fill and an open range.
 */
export function ringView(
  stand: LobbyExtent, swing: LobbyExtent, pitch: number, stage: Rect, w: number, h: number,
  fill = RING_FILL, range: { readonly min: number; readonly max: number } = RING_DISTANCE,
): RingView {
  const base = fitDistance(stand, pitch, stage, w, h, fill);
  const want = Math.min(fitDistance(swing, pitch, stage, w, h, fill), base / SWING_MIN_SCALE);
  const distance = Math.min(range.max, Math.max(range.min, want));
  const b = cylinderBox(swing, pitch, distance, w, h);
  return { pitch, distance, shiftX: stage.x + stage.w / 2 - (b.x + b.w / 2), shiftY: stage.y + stage.h / 2 - (b.y + b.h / 2) };
}

/** Smoothstep. */
export const ease = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** The camera between two slots' views at u (eased), written into `out`. */
export function blendView(views: readonly RingView[], u: number, out: { pitch: number; distance: number; shiftX: number; shiftY: number }): void {
  const n = views.length;
  if (n === 0) return;
  const k = Math.floor(u), t = ease(u - k);
  const a = views[((k % n) + n) % n]!, b = views[(((k + 1) % n) + n) % n]!;
  out.pitch = a.pitch + (b.pitch - a.pitch) * t;
  out.distance = a.distance + (b.distance - a.distance) * t;
  out.shiftX = a.shiftX + (b.shiftX - a.shiftX) * t;
  out.shiftY = a.shiftY + (b.shiftY - a.shiftY) * t;
}
