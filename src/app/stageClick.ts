// Stage embed click to walk (docs/embed.md "Click to walk"): only in a combat scene (one player actor, no crowd, and
// the scene has him attack something on the stage). A left click on the stage walks him there by the game's
// pathfinder, a tile a tick (two running); a click on a tile he cannot stand on walks him to the nearest reachable
// tile toward it, as the game does. He stands there a moment, then runs back to where the scene has him and the scene
// takes him over again from there, so the scene plays on as scripted. While he is away his pet follows him, his
// scripted swings and shots are not drawn, and shots at him fly to where he is. Pure: a wrapper round a scene player
// that rewrites his and his pet's views per tick.

import {
  CYCLES_PER_TICK, Collision, stepDirection,
  type ActorKey, type ActorView, type Area, type CollisionMap, type StageCarry, type Tile,
} from '../shared';
import { canTravel, lineOfSight } from '../engine/collision';
import { findPath, type PathTarget } from '../engine/pathfind';
import { SCENE_LIMITS, SCENE_NPC_KEY, type SceneFrame, type StageScene } from './stageScene';

/** Ticks he stands on the clicked tile before he goes back to the scene. */
export const CLICK_PAUSE = 2;
/** Tiles a tick on the way back (he runs). */
const RETURN_STRIDE = 2;

/** How the scene has him attack: his swing seq, its projectile and spotanim, his attack speed, what he hits. */
export interface ClickAttack {
  readonly seq: number;
  readonly ranged: boolean;
  readonly speed: number;
  /** Scene actor ids he attacks ('boss' = the ring boss), 'boss' first. */
  readonly targets: readonly string[];
  /** His scripted swing's projectile (scene units: heights and progress before the scene's scale). */
  readonly shot?: {
    readonly id: number; readonly delay: number; readonly cycles: number;
    readonly startHeight: number; readonly endHeight: number; readonly slope: number; readonly progress: number;
  };
  /** His scripted swing's spotanim on himself. */
  readonly spot?: { readonly id: number; readonly height: number; readonly delay: number };
}

/**
 * His scripted attack: a seq step of his with a projectile, or followed within 6 ticks by a hit `by` him. The
 * speed is the most common gap between those steps (default 4); null = the scene never has him attack.
 */
export function clickAttack(scene: Pick<StageScene, 'steps'>, id: string): ClickAttack | null {
  const steps = scene.steps ?? [];
  const targets = new Set<string>();
  for (const s of steps) {
    if (s.by === id && s.actor) targets.add(s.actor);
    if (s.actor === id && typeof s.projectile?.to === 'string') targets.add(s.projectile.to);
  }
  targets.delete(id);
  targets.delete('viewer');
  // His shots, on the step of the seq or another step of his on the same tick.
  const shotAt = (at: number) => steps.find((p) => p.actor === id && p.at === at && p.projectile && typeof p.projectile.to === 'string')?.projectile;
  const swings = steps.filter((s) => s.actor === id && typeof s.seq === 'number' && s.seq >= 0
    && (!!shotAt(s.at) || steps.some((h) => h.by === id && h.at >= s.at && h.at <= s.at + 6)));
  if (!swings.length || !targets.size) return null;
  const gaps = new Map<number, number>();
  const ats = [...new Set(swings.map((s) => s.at))].sort((a, b) => a - b);
  for (let i = 1; i < ats.length; i++) {
    const g = ats[i]! - ats[i - 1]!;
    if (g >= 2 && g <= 8) gaps.set(g, (gaps.get(g) ?? 0) + 1);
  }
  const speed = [...gaps].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 4;
  const C = CYCLES_PER_TICK;
  const p = swings.map((s) => shotAt(s.at)).find((x) => x);
  const sp = swings.find((s) => s.spot)?.spot;
  const hitsOn = (t: string): number => steps.filter((s) => (s.by === id && s.actor === t) || (s.actor === id && s.projectile?.to === t)).length;
  return {
    seq: swings[0]!.seq as number, ranged: !!p, speed,
    // The boss first, then what he hits most.
    targets: [...targets].sort((a, b) => (b === 'boss' ? 1 : 0) - (a === 'boss' ? 1 : 0) || hitsOn(b) - hitsOn(a)),
    ...(p ? {
      shot: {
        id: p.id, delay: p.delay ?? 0, cycles: p.cycles ?? p.ticks * C, startHeight: p.startHeight ?? 172,
        endHeight: p.endHeight ?? 124, slope: p.slope ?? 16, progress: p.progress ?? 64,
      },
    } : {}),
    ...(sp ? { spot: { id: sp.id, height: sp.height, delay: sp.delay ?? 0 } } : {}),
  };
}

/**
 * The scene's click-controlled player and his attack, or null = clicks do nothing: a combat scene is one with
 * exactly one player actor, no crowd, and something on the stage he attacks (`empty` = no ring boss on the stage,
 * so only scene actors count as targets).
 */
export function clickCombat(scene: Pick<StageScene, 'actors' | 'crowd' | 'steps'>, empty: boolean): { id: string; attack: ClickAttack } | null {
  if (scene.crowd) return null;
  const players = (scene.actors ?? []).filter((a) => a.player);
  if (players.length !== 1) return null;
  const id = players[0]!.id;
  const a = clickAttack(scene, id);
  if (!a) return null;
  const ids = new Set((scene.actors ?? []).map((x) => x.id));
  const targets = a.targets.filter((t) => (t === 'boss' ? !empty : ids.has(t)));
  return targets.length ? { id, attack: { ...a, targets } } : null;
}

/** A collision map from a walkable test, with `blocked` areas (npc footprints) solid on top. */
export function floorCollision(walk: (x: number, y: number) => boolean, blocked: readonly Area[] = []): CollisionMap {
  const flags = (x: number, y: number): number =>
    !walk(x, y) || blocked.some((b) => x >= b.x && y >= b.y && x < b.x + b.size && y < b.y + b.size) ? Collision.BlockMovementFull : 0;
  return {
    baseX: 0, baseY: 0, width: 0, height: 0, flags,
    canStep: (area, dx, dy) => canTravel(flags, area, dx, dy),
    hasLineOfSight: (from, to) => lineOfSight(flags, from, to),
  };
}

/**
 * Every tile the game's pathfinder walks from `from` toward `target`, one per entry (the start left out). A target
 * he cannot reach gives the walk to the nearest reachable tile (the pathfinder's fallback); empty = he is there
 * already or nothing is reachable.
 */
export function clickRoute(col: CollisionMap, from: Tile, target: PathTarget): Tile[] {
  const r = findPath(col, from, target);
  const out: Tile[] = [];
  let cur = from;
  for (const c of r.checkpoints) {
    while (cur.x !== c.x || cur.y !== c.y) {
      cur = { x: cur.x + Math.sign(c.x - cur.x), y: cur.y + Math.sign(c.y - cur.y), plane: from.plane };
      out.push(cur);
    }
  }
  return out;
}

/** Inverse of carryPoint: a drawn world point back to where the scene laid it out. */
export function uncarryPoint(c: Pick<StageCarry, 'from' | 'to' | 'turn'>, x: number, y: number): [number, number] {
  const s = Math.sin(c.turn), k = Math.cos(c.turn), dx = x - c.to.x, dy = y - c.to.y;
  return [c.from.x + dx * k - dy * s, c.from.y + dx * s + dy * k];
}

/** Whether a screen point is inside a convex quad (either winding). */
export function inQuad(q: readonly { x: number; y: number }[], x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i]!, b = q[(i + 1) % q.length]!;
    const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    if (c === 0) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

export interface ClickPlayerOpts {
  /** The controlled scene actor's id (clickCombat). */
  readonly id: string;
  /** Tiles a tick of the walk to a clicked tile: 2 when the scene's player runs. */
  readonly stride: number;
  /** World tiles he may stand on. */
  readonly walk: (x: number, y: number) => boolean;
  /** The ring boss's footprint at home (its scene moves are followed), null = none on the stage. */
  readonly boss: Area | null;
  readonly attack: ClickAttack;
  /** The scene: its steps name his shots, its actors his pet (`follows` him). */
  readonly scene: Pick<StageScene, 'steps' | 'actors'>;
}

type ScenePlayer = {
  frame(tick: number): SceneFrame;
  begin(tick: number): void;
  bind(...a: never[]): void;
  readonly keys: ReadonlyMap<string, ActorKey>;
};

/** Where one taken-over actor is on a tick. `free` = the scene draws it again. */
interface Track {
  readonly tile: Tile;
  readonly steps: readonly Tile[];
  readonly route: readonly Tile[];
  /** He stands until this tick, then goes back. */
  readonly wait: number;
  readonly free: boolean;
}

const same = (a: Tile, b: Tile): boolean => a.x === b.x && a.y === b.y;
const far = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * A scene player whose one player actor also walks where he is clicked (`click`), then goes back to the scene. Each
 * tick's state follows from the one before, worked out in order from the first order, so frames asked out of order
 * agree; a drawn tile's `prevTile` is always the tile drawn the tick before (the renderer snaps otherwise).
 */
export function createClickPlayer<P extends ScenePlayer>(base: P, o: ClickPlayerOpts): P & {
  /** An order on engine tick `tick`: walk toward `tile`, or attack `target` (a key `attackable` accepts). False = ignored. */
  click(tick: number, order: { readonly tile: Tile } | { readonly target: ActorKey }): boolean;
  /** Whether a click on this actor key is an attack (the scene has him attack it). */
  attackable(key: ActorKey): boolean;
} {
  const C = CYCLES_PER_TICK, atk = o.attack;
  const pets = (o.scene.actors ?? []).filter((a) => a.follows === o.id).map((a) => a.id);
  // His shot steps (index in the scene's steps -> launch delay): a scene projectile's id carries its step index.
  const shotSteps = new Map<number, number>();
  (o.scene.steps ?? []).forEach((s, i) => { if (s.actor === o.id && s.projectile) shotSteps.set(i, s.projectile.delay ?? 0); });
  const key = (id: string): ActorKey | undefined => base.keys.get(id);

  // The scene's own frames, per tick (asked many times a frame); dropped on bind.
  const baseFrames = new Map<number, SceneFrame>();
  const bf = (t: number): SceneFrame => {
    let f = baseFrames.get(t);
    if (!f) {
      f = base.frame(t);
      if (baseFrames.size > 48) baseFrames.delete(baseFrames.keys().next().value!);
      baseFrames.set(t, f);
    }
    return f;
  };
  const baseView = (t: number, id: string): ActorView | undefined => {
    const k = key(id);
    return bf(t).actors.find((a) => a.key === k);
  };
  const bossAt = (t: number): Area | null => {
    if (!o.boss) return null;
    const b = bf(t).boss;
    if (b.hidden) return null;
    return b.move ? { ...b.move.tile, size: o.boss.size } : o.boss;
  };
  const col = (t: number): CollisionMap => {
    const out: Area[] = [];
    const b = bossAt(t);
    if (b) out.push(b);
    // Scene npcs of 2 tiles and more stand solid (pets and small adds do not).
    for (const v of bf(t).actors) if (v.kind === 'npc' && v.size > 1) out.push({ x: v.tile.x, y: v.tile.y, plane: v.tile.plane, size: v.size });
    return floorCollision(o.walk, out);
  };

  // The taken-over ticks: states[i] = tick start + i; [0] = his own track, then one per pet.
  let start = -1;
  let states: Track[][] = [];
  const frames = new Map<number, SceneFrame>();
  const free = (t: number, id: string, prev?: Track): Track => {
    const tile = baseView(t, id)?.tile ?? prev?.tile ?? { x: 0, y: 0, plane: 0 };
    return { tile, steps: [], route: [], wait: -Infinity, free: true };
  };
  const walked = (prev: Track, route: readonly Tile[], n: number, wait: number): Track => {
    const steps = route.slice(0, n);
    return { tile: steps.at(-1) ?? prev.tile, steps, route: route.slice(n), wait, free: false };
  };
  /** One step home: back to the scene's tile for `id` once he stood on it the tick before, or the scene jumps him. */
  const homeward = (s: number, id: string, prev: Track): Track => {
    const v = baseView(s, id), was = baseView(s - 1, id);
    if (!v || !was || same(prev.tile, was.tile) || v.forceMove || v.moveMode === 'teleport' || far(was.tile, v.tile) > 2) return free(s, id, prev);
    const route = clickRoute(col(s), prev.tile, { kind: 'tile', x: v.tile.x, y: v.tile.y });
    // Planned afresh each tick: the scene's tile may move on.
    return route.length ? { ...walked(prev, route, RETURN_STRIDE, -Infinity), route: [] } : free(s, id, prev);
  };
  const next = (s: number, prev: Track[]): Track[] => {
    const p = prev[0]!;
    let me: Track;
    if (p.free) me = free(s, o.id, p);
    else if (p.route.length) {
      const n = Math.min(o.stride, p.route.length);
      me = walked(p, p.route, n, p.route.length === n ? s + CLICK_PAUSE : -Infinity);
    } else if (s <= p.wait) me = walked(p, [], 0, p.wait);
    else me = homeward(s, o.id, p);
    const out = [me];
    pets.forEach((id, j) => {
      const q = prev[j + 1]!;
      if (q.free) out.push(free(s, id, q));
      else if (!me.free) {
        // The game's follower: onto the tile he left, as fast as he went; stands while he stands.
        const route = same(me.tile, p.tile) || same(q.tile, p.tile) ? [] : clickRoute(col(s), q.tile, { kind: 'tile', x: p.tile.x, y: p.tile.y });
        out.push({ ...walked(q, route, Math.max(1, me.steps.length), -Infinity), route: [] });
      } else out.push(homeward(s, id, q));
    });
    return out;
  };
  const upTo = (t: number): void => {
    while (start >= 0 && start + states.length - 1 < t) {
      const s = start + states.length;
      states.push(next(s, states[states.length - 1]!));
    }
  };
  /** Whether his scripted part is off on tick t (he is walking his own way). */
  const away = (t: number): boolean => {
    if (start < 0 || t <= start) return false;
    upTo(t);
    return !states[t - start]![0]!.free;
  };

  /** Actor j's view on tick t (0 = him, then his pets): the scene's, or where his own walk has it. */
  const viewOf = (t: number, j: number, v: ActorView): ActorView => {
    const tr = states[t - start]![j]!;
    // Back in the scene: its own view, a seq it started meanwhile included (a death must still show).
    if (tr.free) return v;
    // Facing: the way it last stepped.
    let orientation = v.orientation;
    for (let i = t; i > start; i--) {
      const cur = states[i - start]![j]!;
      if (cur.free) break;
      if (cur.steps.length) {
        const s0 = cur.steps.length > 1 ? cur.steps[cur.steps.length - 2]! : states[i - start - 1]![j]!.tile, s1 = cur.steps.at(-1)!;
        orientation = stepDirection(s1.x - s0.x, s1.y - s0.y, orientation);
        break;
      }
    }
    const moving = tr.steps.length > 0;
    const { steps: _steps, forceMove: _force, ...rest } = v;
    return {
      ...rest, tile: tr.tile, prevTile: states[t - start - 1]![j]!.tile, moveMode: moving ? (tr.steps.length > 1 ? 'run' : 'walk') : 'none',
      ...(moving ? { steps: tr.steps } : {}), orientation,
      // Standing he faces what the scene has him face and his pet faces him; he swings nothing while away.
      facing: moving ? null : j ? key(o.id) ?? null : v.facing,
      ...(j ? {} : { actionSeq: null, spotAnims: [] }),
    };
  };

  const out = Object.create(base) as P & ReturnType<typeof createClickPlayer>;
  Object.assign(out, {
    frame(tick: number): SceneFrame {
      const f = bf(tick);
      // The order's own tick is the scene's: he sets off the tick after.
      if (start < 0 || tick <= start) return f;
      const hit = frames.get(tick);
      if (hit) return hit;
      upTo(tick);
      const ids = [o.id, ...pets].map(key);
      const actors = f.actors.map((a) => {
        const j = ids.indexOf(a.key);
        return j < 0 ? a : viewOf(tick, j, a);
      });
      // His scripted shots launched while he was away are not drawn.
      const projectiles = f.projectiles.filter((p) => {
        const i = (p.id - SCENE_NPC_KEY) % SCENE_LIMITS.steps;
        const d = p.id >= SCENE_NPC_KEY ? shotSteps.get(i) : undefined;
        return d === undefined || !away((p.startCycle - d) / C);
      });
      const g: SceneFrame = { ...f, actors, projectiles };
      if (frames.size > 8) frames.delete(frames.keys().next().value!);
      frames.set(tick, g);
      return g;
    },
    attackable(k: ActorKey): boolean {
      return atk.targets.some((id) => key(id) === k);
    },
    click(tick: number, order: { readonly tile: Tile } | { readonly target: ActorKey }): boolean {
      let cur: Track[];
      if (start >= 0 && tick >= start) {
        upTo(tick);
        cur = states[tick - start]!;
      } else {
        cur = [o.id, ...pets].map((id) => free(tick, id));
        if (!baseView(tick, o.id)) return false;
      }
      const me = cur[0]!;
      let mine: Track;
      if ('tile' in order) {
        // Toward the clicked tile, or the nearest reachable one toward it; nothing reachable = nothing happens.
        const route = clickRoute(col(tick), me.tile, { kind: 'tile', x: order.tile.x, y: order.tile.y });
        if (!route.length) return false;
        mine = { tile: me.tile, steps: me.steps, route, wait: -Infinity, free: false };
      } else {
        if (!atk.targets.some((id) => key(id) === order.target)) return false;
        // He already fights it in the scene: off-script he heads back to it now.
        if (me.free) return true;
        mine = { ...me, route: [], wait: -Infinity };
      }
      // His pet comes along from where it is.
      const rest = cur.slice(1).map((q) => (q.free ? { ...q, free: false } : q));
      if (start >= 0 && tick >= start) states = states.slice(0, tick - start);
      else {
        start = tick;
        states = [];
      }
      states.push([mine, ...rest]);
      frames.clear();
      return true;
    },
    bind(...a: never[]): void {
      base.bind(...a);
      baseFrames.clear();
      frames.clear();
      // A new boss: the scene takes everyone back.
      start = -1;
      states = [];
    },
  });
  return out;
}
