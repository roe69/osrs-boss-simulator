// Stage embed click to walk (docs/embed.md "Click to walk"): only in a combat scene (one player actor, no crowd, and
// the scene has him attack something on the stage). A left click on the stage walks him there by the game's
// pathfinder, a tile a tick (two running); a click on a tile he cannot stand on walks him to the nearest reachable
// tile toward it, as the game does. Once he stops he goes back to fighting: back into reach of what he fights,
// facing it, swinging at his scripted attack speed. A click on what he attacks walks him into reach and attacks it.
// He stays under click control for the rest of the scene's play. Pure: a wrapper round a scene player that rewrites
// his view per tick.

import {
  Collision, CYCLES_PER_TICK, stepDirection,
  type ActorKey, type ActorSpotAnim, type ActorView, type Area, type CollisionMap, type ProjectileView, type StageCarry, type Tile,
} from '../shared';
import { canTravel, lineOfSight } from '../engine/collision';
import { findPath, type PathTarget } from '../engine/pathfind';
import type { SceneFrame, StageScene } from './stageScene';

/** Ranged reach (tiles) of a player whose scripted attack throws a projectile (own value: most bows, 7). */
export const CLICK_RANGE = 7;
/** Ticks back a frame looks for swings still showing (seq, shot in flight). */
const LOOKBACK = 20;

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
    // The boss first, then what he hits most (what he goes back to after a walk).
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

/** Whether a player on `p` is in reach of `area`: melee = a side tile, ranged = within `reach` and not under it. */
export function inReach(p: Tile, area: Area, reach: number): boolean {
  const dx = Math.max(area.x - p.x, 0, p.x - (area.x + area.size - 1)), dy = Math.max(area.y - p.y, 0, p.y - (area.y + area.size - 1));
  return reach > 1 ? Math.max(dx, dy) <= reach && dx + dy > 0 : dx + dy === 1;
}

/** The walk into reach of `area` from `from` (empty = in reach already, or no way closer). */
export function reachRoute(col: CollisionMap, from: Tile, area: Area, reach: number): Tile[] {
  if (inReach(from, area, reach)) return [];
  const route = clickRoute(col, from, { kind: 'area', area });
  // A ranged attacker stops on the first tile in reach.
  const stop = reach > 1 ? route.findIndex((t) => inReach(t, area, reach)) : -1;
  return stop >= 0 ? route.slice(0, stop + 1) : route;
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

/** One leg of his controlled play: from `from`, set off the tick after `start`, along `route`. */
interface Leg {
  readonly start: number;
  readonly from: Tile;
  readonly route: readonly Tile[];
  /** A fight leg: the actor id he faces and swings at once he stands, from tick `swing0` at his speed. */
  readonly target?: string;
  readonly swing0?: number;
}

export interface ClickPlayerOpts {
  /** The controlled scene actor's id (clickCombat). */
  readonly id: string;
  /** Tiles a tick: 2 when the scene's player runs. */
  readonly stride: number;
  /** World tiles he may stand on. */
  readonly walk: (x: number, y: number) => boolean;
  /** The ring boss's footprint at home (its scene moves are followed), null = none on the stage. */
  readonly boss: Area | null;
  readonly attack: ClickAttack;
  /** The scene's scale (world tiles per scene tile): his projectile's heights grow with it. Default 1. */
  readonly scale?: number;
}

type ScenePlayer = {
  frame(tick: number): SceneFrame;
  begin(tick: number): void;
  bind(...a: never[]): void;
  readonly keys: ReadonlyMap<string, ActorKey>;
};

/** A plan of where he resumes the fight after a stop: the target he goes back to and the walk into its reach. */
export function resumePlan(
  col: CollisionMap, from: Tile, targets: readonly { readonly id: string; readonly area: Area | null }[], reach: number,
): { target: string; route: Tile[] } | null {
  const t = targets.find((x) => x.area);
  return t ? { target: t.id, route: reachRoute(col, from, t.area!, reach) } : null;
}

/** A scene player whose one player actor also walks where he is clicked (`click`), per tick and pure in the tick. */
export function createClickPlayer<P extends ScenePlayer>(base: P, o: ClickPlayerOpts): P & {
  /** An order on engine tick `tick`: walk toward `tile`, or attack `target` (a key `attackable` accepts). False = ignored. */
  click(tick: number, order: { readonly tile: Tile } | { readonly target: ActorKey }): boolean;
  /** Whether a click on this actor key is an attack (the scene has him attack it). */
  attackable(key: ActorKey): boolean;
} {
  const C = CYCLES_PER_TICK, atk = o.attack, K = o.scale ?? 1;
  const reach = atk.ranged ? CLICK_RANGE : 1;
  const key = (): ActorKey | undefined => base.keys.get(o.id);
  const legs: Leg[] = [];
  // Ticks up to which the fight legs are planned (each tick looked at once, in order).
  let planned = -Infinity;
  // His last scripted view: drawn while the scene hides him (he stays where he was sent).
  let template: ActorView | null = null;
  const cache = new Map<number, SceneFrame>();
  // The scene's own frames and his swings, per tick (both asked many times a frame); dropped on a new order or bind.
  const baseFrames = new Map<number, SceneFrame>();
  const swings = new Map<number, { leg: Leg; area: Area } | null>();
  const bf = (t: number): SceneFrame => {
    let f = baseFrames.get(t);
    if (!f) {
      f = base.frame(t);
      if (baseFrames.size > 48) baseFrames.delete(baseFrames.keys().next().value!);
      baseFrames.set(t, f);
    }
    return f;
  };

  const baseView = (t: number): ActorView | undefined => {
    const k = key();
    const v = bf(t).actors.find((a) => a.key === k);
    if (v) template = v;
    return v;
  };
  const bossAt = (t: number): Area | null => {
    if (!o.boss) return null;
    const b = bf(t).boss;
    if (b.hidden) return null;
    return b.move ? { ...b.move.tile, size: o.boss.size } : o.boss;
  };
  /** Where a target (scene actor id or 'boss') stands on tick t; null = not on the stage. */
  const areaOf = (t: number, id: string): Area | null => {
    if (id === 'boss') return bossAt(t);
    const k = base.keys.get(id);
    const v = bf(t).actors.find((a) => a.key === k);
    return v && !v.dead ? { x: v.tile.x, y: v.tile.y, plane: v.tile.plane, size: v.size } : null;
  };
  const blocked = (t: number): Area[] => {
    const out: Area[] = [];
    const b = bossAt(t);
    if (b) out.push(b);
    // Scene npcs of 2 tiles and more stand solid for him (pets and small adds do not).
    for (const v of bf(t).actors) if (v.kind === 'npc' && v.size > 1) out.push({ x: v.tile.x, y: v.tile.y, plane: v.tile.plane, size: v.size });
    return out;
  };
  const col = (t: number): CollisionMap => floorCollision(o.walk, blocked(t));
  const arrival = (l: Leg): number => l.start + Math.ceil(l.route.length / o.stride);
  const legIndex = (t: number): number => {
    for (let i = legs.length - 1; i >= 0; i--) if (legs[i]!.start <= t) return i;
    return -1;
  };
  const tileAt = (l: Leg, t: number): Tile => {
    const i = Math.max(0, Math.min(l.route.length, (t - l.start) * o.stride));
    return i ? l.route[i - 1]! : l.from;
  };
  /** Whether he swings on tick w: a fight leg, standing, on his rhythm, the target there and in reach. */
  const swingAt = (w: number): { leg: Leg; area: Area } | null => {
    if (w <= planned && swings.has(w)) return swings.get(w)!;
    const r = swingOn(w);
    if (w <= planned) {
      if (swings.size > 64) swings.delete(swings.keys().next().value!);
      swings.set(w, r);
    }
    return r;
  };
  const swingOn = (w: number): { leg: Leg; area: Area } | null => {
    const i = legIndex(w);
    const l = legs[i];
    if (!l?.target || l.swing0 === undefined || w < l.swing0 || (w - l.swing0) % atk.speed !== 0) return null;
    const area = areaOf(w, l.target);
    return area && inReach(tileAt(l, w), area, reach) ? { leg: l, area } : null;
  };
  /** His last swing before tick s (any leg), -Infinity = none. */
  const lastSwingBefore = (s: number): number => {
    for (let w = s - 1; w >= s - atk.speed; w--) if (swingAt(w)) return w;
    return -Infinity;
  };
  /** A fight leg from tick s: into reach of `target`, swinging from the tick after he stands, on his rhythm. */
  const fightLeg = (s: number, from: Tile, target: string, route: Tile[], now: boolean): Leg => {
    const stand = s + Math.ceil(route.length / o.stride);
    const first = route.length ? stand + 1 : now ? s : s + 1;
    return { start: s, from, route, target, swing0: Math.max(first, lastSwingBefore(s) + atk.speed) };
  };
  /** Push the legs the fight needs up to tick t: after a walk he goes back to fighting; a target that moved off, he follows. */
  const plan = (t: number): void => {
    if (!legs.length) return;
    for (let s = Math.max(planned + 1, legs[0]!.start + 1); s <= t; s++) {
      planned = s;
      const l = legs[legs.length - 1]!;
      if (s < arrival(l)) continue;
      const here = tileAt(l, s);
      if (!l.target) {
        const p = resumePlan(col(s), here, atk.targets.map((id) => ({ id, area: areaOf(s, id) })), reach);
        if (p) legs.push(fightLeg(s, here, p.target, p.route, false));
        continue;
      }
      // Stood this tick already: is the target still in reach? Else walk after it (once a way closer exists).
      const area = areaOf(s, l.target);
      if (s === arrival(l) && l.route.length) continue;
      if (area && !inReach(here, area, reach)) {
        const route = reachRoute(col(s), here, area, reach);
        if (route.length) legs.push(fightLeg(s, here, l.target, route, false));
      }
    }
  };

  const view = (t: number, v: ActorView): { view: ActorView; shots: ProjectileView[] } => {
    const li = legIndex(t), l = legs[li]!;
    const tile = tileAt(l, t);
    const pl = legs[legIndex(t - 1)];
    const prev = pl ? tileAt(pl, t - 1) : tile;
    const i0 = Math.max(0, Math.min(l.route.length, (t - 1 - l.start) * o.stride)), i1 = Math.max(0, Math.min(l.route.length, (t - l.start) * o.stride));
    const steps = t > l.start ? l.route.slice(i0, i1) : [];
    // Facing: the way he last stepped (in this leg or an earlier one), else what he had.
    let orientation = v.orientation;
    for (let j = li; j >= 0; j--) {
      const g = legs[j]!, n = Math.max(0, Math.min(g.route.length, (t - g.start) * o.stride));
      if (n) {
        const a = n > 1 ? g.route[n - 2]! : g.from, b = g.route[n - 1]!;
        orientation = stepDirection(b.x - a.x, b.y - a.y, orientation);
        break;
      }
    }
    let facing: ActorKey | null = null, actionSeq: ActorView['actionSeq'] = null;
    const spotAnims: ActorSpotAnim[] = [], shots: ProjectileView[] = [];
    const area = l.target ? areaOf(t, l.target) : null;
    if (l.target && area && !steps.length) {
      facing = base.keys.get(l.target) ?? null;
      orientation = Math.round((Math.atan2(-(area.x + area.size / 2 - tile.x - 0.5), -(area.y + area.size / 2 - tile.y - 0.5)) * 1024) / Math.PI) & 2047;
    }
    const k = key()!;
    for (let w = t; w >= t - LOOKBACK; w--) {
      const sw = swingAt(w);
      if (!sw) continue;
      if (!actionSeq && w > t - LOOKBACK / 2) actionSeq = { seqId: atk.seq, startCycle: w * C };
      if (atk.spot && w === (actionSeq?.startCycle ?? -1) / C) spotAnims.push({ spotAnimId: atk.spot.id, height: atk.spot.height * K, startCycle: w * C + atk.spot.delay });
      const sh = atk.shot;
      if (sh && t * C <= w * C + sh.cycles) {
        const to = sw.leg.target!;
        shots.push({
          id: -1 - w, spotAnimId: sh.id, source: k, sourceTile: tileAt(sw.leg, w), target: base.keys.get(to) ?? null,
          targetTile: { x: sw.area.x, y: sw.area.y, plane: sw.area.plane }, startCycle: w * C + sh.delay, endCycle: w * C + sh.cycles,
          startHeight: sh.startHeight * K, endHeight: to === 'boss' ? sh.endHeight : sh.endHeight * K, slope: sh.slope, progress: sh.progress * K, scale: K * 128,
        });
      }
    }
    const { steps: _steps, forceMove: _force, ...rest } = v;
    return {
      view: {
        ...rest, tile, prevTile: steps.length ? prev : tile, moveMode: steps.length ? (o.stride > 1 ? 'run' : 'walk') : 'none',
        ...(steps.length ? { steps } : {}), orientation, facing, actionSeq, spotAnims,
      },
      shots,
    };
  };

  const out = Object.create(base) as P & ReturnType<typeof createClickPlayer>;
  Object.assign(out, {
    frame(tick: number): SceneFrame {
      const f = bf(tick);
      if (legIndex(tick) < 0) return f;
      // One object per tick (the carry and the renderer key on it); its content is fixed once planned to that tick.
      const hit = cache.get(tick);
      if (hit) return hit;
      plan(tick);
      const k = key();
      const v = f.actors.find((a) => a.key === k) ?? template;
      if (!v) return f;
      const mine = view(tick, v);
      const actors = f.actors.some((a) => a.key === k) ? f.actors.map((a) => (a.key === k ? mine.view : a)) : [...f.actors, mine.view];
      // His scripted shots give way to his own.
      const projectiles = [...f.projectiles.filter((p) => p.source !== k), ...mine.shots];
      const g: SceneFrame = { ...f, actors, projectiles };
      if (cache.size > 8) cache.delete(cache.keys().next().value!);
      cache.set(tick, g);
      return g;
    },
    attackable(k: ActorKey): boolean {
      return atk.targets.some((id) => base.keys.get(id) === k);
    },
    click(tick: number, order: { readonly tile: Tile } | { readonly target: ActorKey }): boolean {
      plan(tick);
      const li = legIndex(tick);
      const v = li >= 0 ? undefined : baseView(tick);
      if (li < 0 && !v) return false;
      const from = li >= 0 ? tileAt(legs[li]!, tick) : v!.tile;
      const c = col(tick);
      let leg: Leg;
      if ('tile' in order) {
        // Toward the clicked tile, or the nearest reachable one toward it; nothing reachable = nothing happens.
        const route = clickRoute(c, from, { kind: 'tile', x: order.tile.x, y: order.tile.y });
        if (!route.length) return false;
        leg = { start: tick, from, route };
      } else {
        const id = atk.targets.find((x) => base.keys.get(x) === order.target);
        const area = id && areaOf(tick, id);
        if (!id || !area) return false;
        // A new order replaces the rest first, so its rhythm counts only swings before it.
        while (legs.length && legs[legs.length - 1]!.start >= tick) legs.pop();
        leg = fightLeg(tick, from, id, reachRoute(c, from, area, reach), true);
      }
      while (legs.length && legs[legs.length - 1]!.start >= tick) legs.pop();
      legs.push(leg);
      planned = tick;
      cache.clear();
      swings.clear();
      return true;
    },
    bind(...a: never[]): void {
      base.bind(...a);
      baseFrames.clear();
      swings.clear();
      cache.clear();
    },
  });
  return out;
}
