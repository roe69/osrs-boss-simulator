// Stage embed scene crowd and camera move (docs/embed.md "Crowd", "Camera move"): the scene fields, their checks, the
// seeded layout of who stands where and when each starts cheering, and how far the camera has pulled. Pure; the
// crowd's drawing is render/crowd.ts + render/crowdDraw.ts.

import type { SceneAt, SceneLook } from './stageScene';

/** How far from the scene origin a crowd area or a camera framing may reach, scene tiles. */
export const CROWD_REACH = 48;

export const CROWD_LIMITS = { count: 1500, looks: 32, emotes: 6, avoid: 64, period: [2, 60], frame: 8, cameraTicks: 1500 } as const;

/**
 * A crowd of players on tiles of `area`, each in one of `looks`. Every player keeps its own time (a start offset and a
 * speed 0.8..1.25x) and each round of `period` ticks plays one emote chosen for that player and round, or stands (a
 * `rest` share of rounds), so no two move alike. The same scene always draws the same crowd (`seed`).
 */
export interface SceneCrowd {
  /** How many players (fewer when the area has fewer free tiles), 1..CROWD_LIMITS.count. */
  readonly count: number;
  readonly seed: number;
  /** Inclusive scene tiles [x0, y0, x1, y1] it fills, one player a tile at most, each within CROWD_REACH. */
  readonly area: readonly [number, number, number, number];
  /** Tile rectangles [x0, y0, x1, y1] left empty (a statue, a tree); a tile next to a scene actor is empty too. */
  readonly avoid?: readonly (readonly [number, number, number, number])[];
  /** The deck of bodies dealt to the crowd in turn: a player's `player` items and `look`, as an actor's. */
  readonly looks: readonly { readonly player?: readonly number[]; readonly look?: SceneLook }[];
  /** Seqs a round may play (cheer, clap...), one chosen per player per round. */
  readonly emotes: readonly number[];
  /** Ticks in a round, 2..60; default 8. */
  readonly period?: number;
  /** Share of rounds a player just stands, 0..0.9 (default 0.4). */
  readonly rest?: number;
  /**
   * Share of the `looks` deck (from its first entry) whose players animate, 0..1 (default 1 = everyone). The others,
   * and any player under a set height on screen, hold a standing pose: a big crowd stays cheap.
   */
  readonly live?: number;
  /**
   * Players appear nearest-first to the camera's `from` framing as the camera pulls out (none at its start, all at its
   * end), so a close-up opens on a few. Needs a `camera`.
   */
  readonly grow?: boolean;
  /** Each round starts as a wave out of this scene tile, `ticksPerTile` (0..2, default 0.15) a tile; absent = each player's start is random over a few rounds. */
  readonly wave?: { readonly from: SceneAt; readonly ticksPerTile?: number };
  /** Where they face: 'viewer' (default) or a scene tile. */
  readonly face?: 'viewer' | SceneAt;
  /**
   * The scene tile the crowd gathers round: packed there, thinning out to nobody at the area's edge on each side
   * (an oval with a ragged rim, not a filled rectangle). Absent = spread evenly over the area.
   */
  readonly dense?: SceneAt;
}

/**
 * Scene tiles the camera frames, pulling from `from` to `to` over `ticks` ticks after scene tick `start` (default 0),
 * then holding `to`. Both are `frame`-style lists of 1..8 tiles within CROWD_REACH.
 */
export interface SceneCamera {
  readonly from: readonly SceneAt[];
  readonly to: readonly SceneAt[];
  readonly ticks: number;
  readonly start?: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const farTile = (v: unknown): v is SceneAt => Array.isArray(v) && v.length === 2 && v.every((n) => whole(n, -CROWD_REACH, CROWD_REACH));
const rect = (v: unknown): boolean => Array.isArray(v) && v.length === 4 && v.every((n) => whole(n, -CROWD_REACH, CROWD_REACH)) && (v[0] as number) <= (v[2] as number) && (v[1] as number) <= (v[3] as number);
const only = (o: Record<string, unknown>, keys: readonly string[]): string | undefined => Object.keys(o).find((k) => !keys.includes(k));

/** The first problem with a scene's `crowd`, or null. `lookCheck` validates a deck entry as an actor's player + look. */
export function crowdError(c: unknown, fixed: boolean, lookCheck: (player: unknown, look: unknown) => string | null): string | null {
  if (fixed) return 'crowd: not for a fixed scene';
  if (!isObj(c)) return 'crowd: not an object';
  const bad = only(c, ['count', 'seed', 'area', 'avoid', 'looks', 'emotes', 'period', 'rest', 'live', 'grow', 'wave', 'face', 'dense']);
  if (bad) return `crowd: no ${bad}`;
  if (!whole(c.count, 1, CROWD_LIMITS.count)) return `crowd: count is 1..${CROWD_LIMITS.count}`;
  if (!whole(c.seed, 0, 0x7fffffff)) return 'crowd: seed is a whole number';
  if (!rect(c.area)) return `crowd: area is [x0, y0, x1, y1] tiles within ${CROWD_REACH}`;
  if (c.avoid !== undefined && !(Array.isArray(c.avoid) && c.avoid.length <= CROWD_LIMITS.avoid && c.avoid.every(rect))) return `crowd: avoid is up to ${CROWD_LIMITS.avoid} [x0, y0, x1, y1] rectangles`;
  if (!Array.isArray(c.looks) || c.looks.length < 1 || c.looks.length > CROWD_LIMITS.looks) return `crowd: looks is 1..${CROWD_LIMITS.looks} entries`;
  for (const [i, l] of c.looks.entries()) {
    if (!isObj(l) || only(l, ['player', 'look'])) return `crowd.looks[${i}]: { player?, look? }`;
    const e = lookCheck(l.player ?? [], l.look);
    if (e) return `crowd.looks[${i}]: ${e}`;
  }
  if (!Array.isArray(c.emotes) || c.emotes.length < 1 || c.emotes.length > CROWD_LIMITS.emotes || !c.emotes.every((s) => whole(s, 0, (1 << 20) - 1))) return `crowd: emotes is 1..${CROWD_LIMITS.emotes} seq ids`;
  if (c.period !== undefined && !whole(c.period, CROWD_LIMITS.period[0], CROWD_LIMITS.period[1])) return `crowd: period is ${CROWD_LIMITS.period[0]}..${CROWD_LIMITS.period[1]} ticks`;
  if (c.rest !== undefined && !(typeof c.rest === 'number' && c.rest >= 0 && c.rest <= 0.9)) return 'crowd: rest is 0..0.9';
  if (c.live !== undefined && !(typeof c.live === 'number' && c.live >= 0 && c.live <= 1)) return 'crowd: live is 0..1';
  if (c.grow !== undefined && typeof c.grow !== 'boolean') return 'crowd: grow is true or false';
  if (c.wave !== undefined) {
    const w = c.wave;
    if (!isObj(w) || only(w, ['from', 'ticksPerTile']) || !farTile(w.from)) return 'crowd: wave is { from: [x, y], ticksPerTile? }';
    if (w.ticksPerTile !== undefined && !(typeof w.ticksPerTile === 'number' && w.ticksPerTile >= 0 && w.ticksPerTile <= 2)) return 'crowd: wave.ticksPerTile is 0..2';
  }
  if (c.face !== undefined && c.face !== 'viewer' && !farTile(c.face)) return 'crowd: face is viewer or a tile [x, y]';
  if (c.dense !== undefined && !farTile(c.dense)) return 'crowd: dense is a tile [x, y]';
  return null;
}

/** The first problem with a scene's `camera`, or null. */
export function cameraError(c: unknown): string | null {
  if (!isObj(c) || only(c, ['from', 'to', 'ticks', 'start'])) return 'camera: { from, to, ticks, start? }';
  for (const k of ['from', 'to'] as const) {
    const f = c[k];
    if (!(Array.isArray(f) && f.length >= 1 && f.length <= CROWD_LIMITS.frame && f.every(farTile))) return `camera: ${k} is 1..${CROWD_LIMITS.frame} [x, y] tiles within ${CROWD_REACH}`;
  }
  if (!whole(c.ticks, 1, CROWD_LIMITS.cameraTicks)) return `camera: ticks is 1..${CROWD_LIMITS.cameraTicks}`;
  if (c.start !== undefined && !whole(c.start, 0, CROWD_LIMITS.cameraTicks)) return `camera: start is 0..${CROWD_LIMITS.cameraTicks}`;
  return null;
}

/** How far a camera move has pulled at scene tick `ticks` (fractional), 0 = `from`, 1 = `to`, eased at both ends. */
export function cameraProgress(c: SceneCamera, ticks: number): number {
  const t = Math.min(1, Math.max(0, (ticks - (c.start ?? 0)) / c.ticks));
  return t * t * (3 - 2 * t);
}

/** Mulberry32: a seeded draw 0..1 (own value). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One crowd player before it is placed in the world. */
export interface CrowdSpot {
  /** Scene tile. */
  readonly at: SceneAt;
  /** A step off the tile's centre, tiles. */
  readonly dx: number;
  readonly dy: number;
  readonly look: number;
  readonly emote: number;
  /** Its own speed, 0.8..1.25 (1 = the scene's clock). */
  readonly rate: number;
  /** Ticks after the scene start its first round begins (negative = it is already part way through one). */
  readonly delay: number;
  /** A small turn off the crowd's facing, JAU11. */
  readonly turn: number;
}

/** Ticks per tile of a wave when `ticksPerTile` is left out. */
export const WAVE_TICKS_PER_TILE = 0.15;
/**
 * Most a player steps off its tile centre (tiles) and turns off the facing (JAU11). No step: each stands in the
 * middle of its own tile, as players do, so a full floor reads as one player a tile.
 */
const JITTER = 0, TURN = 70;
/** How ragged a `dense` crowd's rim is: the share of the oval's reach over which its last tiles are drawn at random. */
const DENSE_RIM = 0.1;

/**
 * Who stands where: up to `count` distinct free tiles of the area (not in an `avoid` rectangle, not on a tile of
 * `taken` (scene actors: their neighbours stay free to take), not on or next to a tile of `around` (locs)), chosen by
 * the seed, bodies dealt round the deck, each with its first emote and start delay. A wave starts each player's
 * round `ticksPerTile` per tile of distance from the wave's tile; without one the rounds start at random through
 * the first.
 */
export function crowdLayout(c: SceneCrowd, taken: readonly SceneAt[] = [], near?: SceneAt, around: readonly SceneAt[] = []): CrowdSpot[] {
  const [x0, y0, x1, y1] = c.area;
  const rnd = seeded(c.seed);
  const skip = new Set<number>();
  const key = (x: number, y: number): number => (x + 128) * 256 + (y + 128);
  for (const [a, b, e, f] of c.avoid ?? []) for (let x = a; x <= e; x++) for (let y = b; y <= f; y++) skip.add(key(x, y));
  for (const [x, y] of taken) skip.add(key(x, y));
  for (const [x, y] of around) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) skip.add(key(x + i, y + j));
  const cells: SceneAt[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!skip.has(key(x, y))) cells.push([x, y]);
  let n = Math.min(c.count, cells.length);
  if (c.dense) {
    // Filled from the dense tile outward over the oval through the area's edge on each side (its distance 1), every
    // free tile taken up to the rim: a little noise on each tile's distance makes the rim ragged, never a hole inside.
    const [cx, cy] = c.dense;
    const reach = (v: number, lo: number, hi: number, at: number): number => (v - at) / Math.max(1, v < at ? at - lo : hi - at);
    const keyed: { cell: SceneAt; k: number }[] = [];
    for (const cell of cells) {
      const d = Math.hypot(reach(cell[0], x0, x1, cx), reach(cell[1], y0, y1, cy));
      const u = rnd();
      if (d < 1) keyed.push({ cell, k: d + u * DENSE_RIM });
    }
    keyed.sort((a, b) => a.k - b.k);
    n = Math.min(n, keyed.length);
    for (let i = 0; i < n; i++) cells[i] = keyed[i]!.cell;
  } else {
    for (let i = 0; i < n; i++) {
      const j = i + Math.floor(rnd() * (cells.length - i));
      const t = cells[i]!;
      cells[i] = cells[j]!;
      cells[j] = t;
    }
  }
  const period = c.period ?? 8, per = c.wave?.ticksPerTile ?? WAVE_TICKS_PER_TILE;
  const out: CrowdSpot[] = [];
  for (let i = 0; i < n; i++) {
    const at = cells[i]!;
    const delay = c.wave ? Math.hypot(at[0] - c.wave.from[0], at[1] - c.wave.from[1]) * per + rnd() * 0.5 : rnd() * period * 4;
    out.push({
      at, dx: (rnd() * 2 - 1) * JITTER, dy: (rnd() * 2 - 1) * JITTER, look: i % c.looks.length, emote: Math.floor(rnd() * c.emotes.length), rate: 0.8 + rnd() * 0.45,
      delay, turn: Math.round((rnd() * 2 - 1) * TURN),
    });
  }
  // Nearest first to `near`, with a little noise so the growing crowd is a ragged edge, not rings.
  if (near) {
    const key = out.map((p, i) => Math.hypot(p.at[0] - near[0], p.at[1] - near[1]) + rnd() * 2.5 + i * 0);
    const order = out.map((_, i) => i).sort((a, b) => key[a]! - key[b]!);
    return order.map((i) => out[i]!);
  }
  return out;
}

/** The corners of a crowd's area as scene tiles, for a camera fit. */
export function crowdCorners(c: SceneCrowd): SceneAt[] {
  const [x0, y0, x1, y1] = c.area;
  return [[x0, y0], [x1, y0], [x0, y1], [x1, y1]];
}
