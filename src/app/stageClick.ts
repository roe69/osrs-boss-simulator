// Stage embed click to walk (docs/embed.md "Click to walk"): in a scene with exactly one player actor, a left click
// on the stage floor walks that player there by the game's pathfinder, a tile a tick (two running), and a click on
// what he attacks in the scene walks him into reach and swings at it. His scripted steps pause while he is under
// click control; a few idle ticks after his last order he walks back to where the scene has him and the scene
// carries on. Pure: a wrapper round a scene player that rewrites his view per tick.

import {
  Collision, CYCLES_PER_TICK, stepDirection,
  type ActorKey, type ActorView, type Area, type CollisionMap, type StageCarry, type Tile,
} from '../shared';
import { canTravel, lineOfSight } from '../engine/collision';
import { findPath, type PathTarget } from '../engine/pathfind';
import type { SceneFrame, StageScene } from './stageScene';

/** Idle ticks after the last order before he walks back to the scene (own value). */
export const CLICK_IDLE = 5;
/** Swings an attack click makes before he idles (own value). */
export const CLICK_SWINGS = 3;
/** Ranged reach (tiles) of a player whose scripted attack throws a projectile (own value: most bows, 7). */
export const CLICK_RANGE = 7;
/** Walk-backs that find the scene moved on before he arrived, before he is handed back wherever he is. */
const MAX_CHASES = 6;

/** The scene actor id a click controls: the only player actor of a scene with no crowd; null = clicks do nothing. */
export function clickActor(scene: Pick<StageScene, 'actors' | 'crowd'>): string | null {
  if (scene.crowd) return null;
  const players = (scene.actors ?? []).filter((a) => a.player);
  return players.length === 1 ? players[0]!.id : null;
}

/** How the scene has him attack: his swing seq, whether it throws a projectile, his attack speed, what he hits. */
export interface ClickAttack {
  readonly seq: number;
  readonly ranged: boolean;
  readonly speed: number;
  /** Scene actor ids he attacks ('boss' = the ring boss). */
  readonly targets: ReadonlySet<string>;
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
  const swings = steps.filter((s) => s.actor === id && typeof s.seq === 'number' && s.seq >= 0
    && (!!s.projectile || steps.some((h) => h.by === id && h.at >= s.at && h.at <= s.at + 6)));
  if (!swings.length || !targets.size) return null;
  const gaps = new Map<number, number>();
  const ats = [...new Set(swings.map((s) => s.at))].sort((a, b) => a - b);
  for (let i = 1; i < ats.length; i++) {
    const g = ats[i]! - ats[i - 1]!;
    if (g >= 2 && g <= 8) gaps.set(g, (gaps.get(g) ?? 0) + 1);
  }
  const speed = [...gaps].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 4;
  return { seq: swings[0]!.seq as number, ranged: swings.some((s) => !!s.projectile), speed, targets };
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

/** Every tile the game's pathfinder walks from `from` to `target`, one per entry (the start left out). */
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

/** One leg of a controlled walk: from `from`, set off the tick after `start`, along `route`. */
interface Leg {
  readonly start: number;
  readonly from: Tile;
  readonly route: readonly Tile[];
  readonly back: boolean;
  /** An attack order: the key it faces and swings at, from the leg's arrival. */
  readonly target?: { readonly key: ActorKey; readonly area: Area };
}

export interface ClickPlayerOpts {
  /** The controlled scene actor's id (clickActor). */
  readonly id: string;
  /** Tiles a tick: 2 when the scene's player runs. */
  readonly stride: number;
  /** World tiles he may stand on. */
  readonly walk: (x: number, y: number) => boolean;
  /** The ring boss's footprint at home (its scene moves are followed), null = none on the stage. */
  readonly boss: Area | null;
  readonly attack: ClickAttack | null;
  readonly idle?: number;
}

type ScenePlayer = {
  frame(tick: number): SceneFrame;
  begin(tick: number): void;
  bind(...a: never[]): void;
  readonly keys: ReadonlyMap<string, ActorKey>;
};

/** A scene player whose one player actor also walks where he is clicked (`click`), per tick and pure in the tick. */
export function createClickPlayer<P extends ScenePlayer>(base: P, o: ClickPlayerOpts): P & {
  /** An order on engine tick `tick`: walk to `tile`, or attack `target` (a key `attackable` accepts). False = ignored. */
  click(tick: number, order: { readonly tile: Tile } | { readonly target: ActorKey }): boolean;
  /** Whether a click on this actor key is an attack (the scene has him attack it). */
  attackable(key: ActorKey): boolean;
  /** Whether the scene has him again on engine tick `tick` (never clicked, or walked back). */
  released(tick: number): boolean;
} {
  const idle = o.idle ?? CLICK_IDLE;
  const C = CYCLES_PER_TICK;
  const key = (): ActorKey | undefined => base.keys.get(o.id);
  const legs: Leg[] = [];
  // Where he is handed back (tick), once the walk back has found the scene's tile; computed lazily in order.
  let release = Infinity, chases = 0;
  // His last scripted view: drawn while the scene hides him (he stays where he was sent).
  let template: ActorView | null = null;
  const cache = new Map<number, SceneFrame>();

  const baseView = (t: number): ActorView | undefined => {
    const k = key();
    const v = base.frame(t).actors.find((a) => a.key === k);
    if (v) template = v;
    return v;
  };
  const bossAt = (t: number): Area | null => {
    const m = o.boss && base.frame(t).boss.move;
    return o.boss && m ? { ...m.tile, size: o.boss.size } : o.boss;
  };
  const npcArea = (t: number, k: ActorKey): Area | null => {
    if (k === base.keys.get('boss')) return bossAt(t);
    const v = base.frame(t).actors.find((a) => a.key === k);
    return v ? { x: v.tile.x, y: v.tile.y, plane: v.tile.plane, size: v.size } : null;
  };
  const blocked = (t: number): Area[] => {
    const out: Area[] = [];
    const b = bossAt(t);
    if (b) out.push(b);
    // Scene npcs of 2 tiles and more stand solid for him (pets and small adds do not).
    for (const v of base.frame(t).actors) if (v.kind === 'npc' && v.size > 1) out.push({ x: v.tile.x, y: v.tile.y, plane: v.tile.plane, size: v.size });
    return out;
  };
  const arrival = (l: Leg): number => l.start + Math.ceil(l.route.length / o.stride);
  // His first swing: the tick after his last step (never while stepping), or at once when already in reach.
  const swingFrom = (l: Leg): number => arrival(l) + (l.route.length ? 1 : 0);
  // The tick his order is done and the idle count starts: arrival, or the last swing of an attack.
  const doneAt = (l: Leg): number => (l.target && o.attack ? swingFrom(l) + (CLICK_SWINGS - 1) * o.attack.speed : arrival(l));
  const legAt = (t: number): Leg | undefined => {
    for (let i = legs.length - 1; i >= 0; i--) if (legs[i]!.start <= t) return legs[i];
    return undefined;
  };
  const tileAt = (l: Leg, t: number): Tile => {
    const i = Math.max(0, Math.min(l.route.length, (t - l.start) * o.stride));
    return i ? l.route[i - 1]! : l.from;
  };
  /** Plan walk-back legs up to tick t (each found from where the last one left him). */
  const plan = (t: number): void => {
    while (release === Infinity && legs.length) {
      const l = legs[legs.length - 1]!;
      const at = l.back ? arrival(l) : doneAt(l) + idle;
      if (at > t) return;
      const v = baseView(at), here = tileAt(l, at);
      // The scene hides him, or it has him where he stands: handed back.
      if (!v || (v.tile.x === here.x && v.tile.y === here.y) || chases >= MAX_CHASES) {
        release = at;
        return;
      }
      if (l.back) chases++;
      const route = clickRoute(floorCollision(o.walk, blocked(at)), here, { kind: 'tile', x: v.tile.x, y: v.tile.y });
      // No way back: handed back where he is (the scene's own move puts him right).
      if (!route.length) {
        release = at;
        return;
      }
      legs.push({ start: at, from: here, route, back: true });
    }
  };

  const view = (t: number, v: ActorView): ActorView => {
    const l = legAt(t)!;
    const tile = tileAt(l, t);
    const prevLeg = legAt(t - 1);
    const prev = prevLeg ? tileAt(prevLeg, t - 1) : tile;
    const i0 = Math.max(0, Math.min(l.route.length, (t - 1 - l.start) * o.stride)), i1 = Math.max(0, Math.min(l.route.length, (t - l.start) * o.stride));
    const steps = t > l.start ? l.route.slice(i0, i1) : [];
    // Facing: the way he last stepped (in this order or an earlier one), else what he had.
    let orientation = v.orientation;
    for (let j = legs.indexOf(l); j >= 0; j--) {
      const g = legs[j]!, n = Math.max(0, Math.min(g.route.length, (t - g.start) * o.stride));
      if (n) {
        const a = n > 1 ? g.route[n - 2]! : g.from, b = g.route[n - 1]!;
        orientation = stepDirection(b.x - a.x, b.y - a.y, orientation);
        break;
      }
    }
    let facing: ActorKey | null = null, actionSeq: ActorView['actionSeq'] = null;
    if (l.target && !steps.length && t >= arrival(l)) {
      facing = l.target.key;
      const a = l.target.area;
      orientation = Math.round((Math.atan2(-(a.x + a.size / 2 - tile.x - 0.5), -(a.y + a.size / 2 - tile.y - 0.5)) * 1024) / Math.PI) & 2047;
      if (o.attack) {
        const k = Math.floor((t - swingFrom(l)) / o.attack.speed), at = swingFrom(l) + Math.min(k, CLICK_SWINGS - 1) * o.attack.speed;
        if (k >= 0) actionSeq = { seqId: o.attack.seq, startCycle: at * C };
      }
    }
    const { steps: _steps, forceMove: _force, ...rest } = v;
    return {
      ...rest, tile, prevTile: steps.length ? prev : tile, moveMode: steps.length ? (o.stride > 1 ? 'run' : 'walk') : 'none',
      ...(steps.length ? { steps } : {}), orientation, facing, actionSeq,
    };
  };

  const out = Object.create(base) as P & ReturnType<typeof createClickPlayer>;
  Object.assign(out, {
    frame(tick: number): SceneFrame {
      const f = base.frame(tick);
      const l = legAt(tick);
      if (!l) return f;
      plan(tick);
      if (tick >= release) return f;
      // One object per tick (the carry and the renderer key on it); its content is fixed once planned to that tick.
      const hit = cache.get(tick);
      if (hit) return hit;
      const k = key();
      const v = f.actors.find((a) => a.key === k) ?? template;
      if (!v) return f;
      const mine = view(tick, v);
      const actors = f.actors.some((a) => a.key === k) ? f.actors.map((a) => (a.key === k ? mine : a)) : [...f.actors, mine];
      // His own scripted shots stay with the script: none leave him while he is clicked about.
      const projectiles = f.projectiles.filter((p) => p.source !== k);
      const g: SceneFrame = { ...f, actors, projectiles };
      if (cache.size > 8) cache.delete(cache.keys().next().value!);
      cache.set(tick, g);
      return g;
    },
    attackable(k: ActorKey): boolean {
      if (!o.attack) return false;
      for (const id of o.attack.targets) if (base.keys.get(id) === k) return true;
      return false;
    },
    released(tick: number): boolean {
      if (!legs.length) return true;
      plan(tick);
      return tick >= release;
    },
    click(tick: number, order: { readonly tile: Tile } | { readonly target: ActorKey }): boolean {
      const before = legAt(tick);
      plan(tick);
      const live = !!before && tick < release;
      const v = live ? undefined : baseView(tick);
      if (!live && !v) return false;
      const from = live ? tileAt(before!, tick) : v!.tile;
      let route: Tile[], target: Leg['target'];
      const col = floorCollision(o.walk, blocked(tick));
      if ('tile' in order) {
        if (!o.walk(order.tile.x, order.tile.y)) return false;
        route = clickRoute(col, from, { kind: 'tile', x: order.tile.x, y: order.tile.y });
        if (!route.length && (from.x !== order.tile.x || from.y !== order.tile.y)) return false;
      } else {
        const area = npcArea(tick, order.target);
        if (!area || !(o.attack && [...o.attack.targets].some((id) => base.keys.get(id) === order.target))) return false;
        target = { key: order.target, area };
        const reach = o.attack.ranged ? CLICK_RANGE : 1;
        const near = (p: Tile): boolean => {
          const dx = Math.max(area.x - p.x, 0, p.x - (area.x + area.size - 1)), dy = Math.max(area.y - p.y, 0, p.y - (area.y + area.size - 1));
          return reach > 1 ? Math.max(dx, dy) <= reach && dx + dy > 0 : dx + dy === 1;
        };
        if (near(from)) route = [];
        else {
          route = clickRoute(col, from, { kind: 'area', area });
          // A ranged attacker stops on the first tile in reach.
          const stop = route.findIndex(near);
          if (stop >= 0) route = route.slice(0, stop + 1);
        }
      }
      // A new order replaces whatever came after this tick.
      while (legs.length && legs[legs.length - 1]!.start >= tick) legs.pop();
      legs.push({ start: tick, from, route, back: false, ...(target ? { target } : {}) });
      release = Infinity;
      chases = 0;
      cache.clear();
      return true;
    },
  });
  return out;
}
