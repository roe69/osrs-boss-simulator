// Scene followers (a player's pet, actor `follows`; docs/embed.md "Followers"): worked out per tick from the views
// the stage draws, so a pet follows its owner wherever he is drawn - his scripted walk, a loop restart, an exact move,
// a click walk (stageClick.ts) - in the laid-out space the frame is drawn from (a turned slot's carry and arena relief
// apply to both after). Pure in the tick: each tick follows from the one before, worked out in order from the first
// one asked, so frames asked out of order (the follow camera) agree.

import { CYCLES_PER_TICK, TILE_UNITS, stepDirection, type ActorKey, type ActorView, type Area, type LocView, type Tile } from '../shared';
import { advance, cycleStep, forcedPoint, ingestView, Mover, PLAYER_TURN, type MoverInfo } from '../render/motion';
import type { SceneFrame } from './stageScene';

/**
 * A follower is put down next to its owner when he is further than this (world tiles; the game's pets do once he
 * is out of their reach - the distance is UNVERIFIED), and when he is put down himself (a loop restart, a teleport).
 */
export const FOLLOW_TELEPORT = 12;
/** Ticks a floor map anim (fire, dust) counts as a hazard from its start (own value; its seq length is not known here). */
const FOLLOW_HAZARD_TICKS = 3;
/** How far round a follower looks for its way (world tiles). */
const FOLLOW_SEARCH = 24;
/** Follower ticks kept behind the newest one worked out (the follow camera asks a few either side of now). */
const FOLLOW_KEEP = 64;
/** Ticks worked out in one go at most (30 minutes); an ask further on starts the walk again there. */
const FOLLOW_CATCH_UP = 3000;

/** What a scene player tells the follower layer (createScenePlayer `followers`). */
export interface SceneFollowers {
  /** World tiles per scene tile: a follower stands on a unit x unit block. */
  readonly unit: number;
  /** Each follower, its owner and its home (a tile beside the owner's own). */
  readonly list: readonly { readonly id: string; readonly owner: string; readonly home: Tile }[];
  /** Whether follower `id` may stand on world tile (x, y): the floor and its `followTiles`. */
  open(id: string, x: number, y: number): boolean;
  /** The footprint a frame's loc view stands on, undefined = none (scenery, floor decoration). */
  solid(v: LocView): { readonly tile: Tile; readonly w: number; readonly h: number } | undefined;
  /** The ring boss's footprint at home (its moves come with each frame), null = none on the scene's floor. */
  boss(): Area | null;
  /** The scene's first played tick (Infinity while it is held): followers walk from there. */
  start(): number;
}

const STEPS8: readonly (readonly [number, number])[] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
const at = (t: Tile, dx: number, dy: number): Tile => ({ x: t.x + dx, y: t.y + dy, plane: t.plane });
const same = (a: Tile, b: Tile): boolean => a.x === b.x && a.y === b.y;
const span = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * One tick of the game's follower, as measured from recordings of a player's own pet (replays/community:
 * quests/OSRS-TheBloodMoonRises-4288, levi/OSRS-Yama-3285, misc/OSRS-Session-3153): it heads for `target` and stops
 * orthogonally next to it, never on it; diagonally first unless that leaves it on the target's corner, round whatever
 * is in the way (a diagonal step needs both straight steps clear). The game's target is the tile its owner stood on at
 * the end of the tick before; the stage passes the tile he is DRAWN on at the tick's start (his local point), which
 * the client's mover keeps up to two tiles behind his tile. `budget` = world tiles it may step this tick (his speed:
 * one walking, two running). `free(t)` = a unit block at SW tile t is clear of everything but him; `owner` = the
 * tiles he is on or crosses (his tile now last): never stood on. Where it stands is not clear (he walks onto it) it
 * steps out of his way. Returns its steps this tick, empty = it stands.
 */
export function followStep(pet: Tile, target: Tile, owner: readonly Tile[], unit: number, budget: number, free: (t: Tile) => boolean): Tile[] {
  const over = (a: Tile, o: Tile): boolean => Math.abs(a.x - o.x) < unit && Math.abs(a.y - o.y) < unit;
  const side = (a: Tile, o: Tile): boolean => span(a, o) === unit && Math.min(Math.abs(a.x - o.x), Math.abs(a.y - o.y)) < unit;
  const ok = (t: Tile): boolean => !owner.some((o) => over(t, o)) && !over(t, target) && free(t);
  const now = owner.at(-1)!;
  const corner = (c: Tile, dx: number, dy: number): boolean => dx === 0 || dy === 0 || (ok(at(c, dx, 0)) && ok(at(c, 0, dy)));
  const canStep = (c: Tile, dx: number, dy: number): boolean => ok(at(c, dx, dy)) && corner(c, dx, dy);
  if (side(pet, target) && ok(pet)) return [];
  // Steps left to a tile next to the target, out from those tiles until the pet's own is reached.
  const id = (t: Tile): number => (t.x & 0xffff) * 65536 + (t.y & 0xffff);
  const dist = new Map<number, number>();
  let ring = [at(target, -unit, 0), at(target, unit, 0), at(target, 0, -unit), at(target, 0, unit)].filter(ok);
  for (const t of ring) dist.set(id(t), 0);
  for (let d = 1; d <= FOLLOW_SEARCH && ring.length && !dist.has(id(pet)); d++) {
    const next: Tile[] = [];
    for (const c of ring) {
      for (const [dx, dy] of STEPS8) {
        const t = at(c, dx, dy);
        if (dist.has(id(t)) || !(same(t, pet) || ok(t)) || !corner(c, dx, dy)) continue;
        dist.set(id(t), d);
        next.push(t);
      }
    }
    ring = next;
  }
  const left = (t: Tile): number => dist.get(id(t)) ?? Infinity;
  const steps: Tile[] = [];
  let cur = pet;
  while (steps.length < budget && left(cur) > 0 && left(cur) < Infinity) {
    const c = cur, here = left(c);
    const sx = Math.sign(target.x - c.x), sy = Math.sign(target.y - c.y);
    const diag = at(c, sx, sy);
    const diagOk = sx !== 0 && sy !== 0 && !(span(diag, target) === unit && !side(diag, target));
    const order: (readonly [number, number])[] = [...(diagOk ? [[sx, sy] as const] : []), [sx, 0], [0, sy], ...STEPS8];
    const pick = order.find(([dx, dy]) => (dx !== 0 || dy !== 0) && left(at(c, dx, dy)) === here - 1 && canStep(c, dx, dy));
    if (!pick) break;
    cur = at(c, pick[0], pick[1]);
    steps.push(cur);
  }
  if (steps.length || ok(pet)) return steps;
  // Out of his way: the nearest clear block in its budget (one next to him first), straight there; on the way it may
  // still overlap him (a block bigger than a tile), never anything else.
  const ways: Tile[][] = [];
  for (let dx = -budget; dx <= budget; dx++) {
    for (let dy = -budget; dy <= budget; dy++) {
      const way: Tile[] = [];
      for (let c = pet; !same(c, at(pet, dx, dy));) way.push((c = at(c, Math.sign(pet.x + dx - c.x), Math.sign(pet.y + dy - c.y))));
      if (way.length && ok(way.at(-1)!) && way.every(free)) ways.push(way);
    }
  }
  ways.sort((a, b) => Number(!side(a.at(-1)!, now)) - Number(!side(b.at(-1)!, now)) || a.length - b.length
    || span(a.at(-1)!, target) - span(b.at(-1)!, target));
  return ways[0] ?? [];
}

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A follower on one tick: its tile, its steps onto it, and whether it was put there (drawn as a snap). */
interface FollowState {
  readonly tile: Tile;
  readonly steps: readonly Tile[];
  readonly jump: boolean;
  /** Its owner's client mover at the end of the tick (where he is drawn then), null while he is not shown. */
  readonly mover: Mover | null;
  /** No clear tile near him: not drawn this tick. */
  readonly hidden?: boolean;
}

/** An owner's mover as the renderer runs it (motion.ts): his drawn point, not his tile. */
const MOVER_SEQS = { stand: -1, walk: -1, back: -1, left: -1, right: -1, run: -1, runBack: -1, runLeft: -1, runRight: -1, turnLeft: -1, turnRight: -1 };
const centreOf = (v: ActorView) => (t: Tile): [number, number] => [t.x * TILE_UNITS + v.size * 64, t.y * TILE_UNITS + v.size * 64];
const tileUnder = (x: number, y: number, v: ActorView): Tile => ({ x: Math.floor((x - (v.size - 1) * 64) / TILE_UNITS), y: Math.floor((y - (v.size - 1) * 64) / TILE_UNITS), plane: v.tile.plane });

/**
 * His mover through tick t (from `m`, where the tick before left it; null = he starts here) and every tile he is
 * drawn on during it, an exact move's slide included. Movement only: the seqs that hold a mover still are not known
 * here (scene steps drop them on a step tick).
 */
function ownerTick(m0: Mover | null, v: ActorView, t: number): { mover: Mover; start: Tile; drawn: Tile[] } {
  const centre = centreOf(v);
  const m = m0 ? Object.assign(Object.create(Mover.prototype) as Mover, m0, { path: m0.path.slice() }) : new Mover(...centre(v.prevTile), v.prevTile, v.orientation, -1);
  const start = tileUnder(m.x, m.y, v);
  ingestView(m, v, centre);
  const info: MoverInfo = { seqs: MOVER_SEQS, turnSpeed: v.kind === 'player' ? PLAYER_TURN : 32, rotates: true, action: () => null };
  const drawn: Tile[] = [];
  for (let c = 1; c <= CYCLES_PER_TICK; c++) {
    const cycle = t * CYCLES_PER_TICK + c;
    advance(m, info, 1, null);
    // Facing an actor he turns without slowing; where it is does not change his speed.
    cycleStep(m, info, cycle, v.facing ? [m.x, m.y] : null, v.orientation);
    const at = v.forceMove ? forcedPoint(v, cycle, 0, 0)! : [m.x, m.y];
    const u = tileUnder(at[0]!, at[1]!, v);
    if (!drawn.some((d) => same(d, u))) drawn.push(u);
  }
  return { mover: m, start, drawn };
}

type Player = {
  frame(tick: number): SceneFrame;
  begin(tick: number): void;
  bind(...a: never[]): void;
  readonly keys: ReadonlyMap<string, ActorKey>;
  readonly followers?: SceneFollowers;
};

/**
 * A scene player (or a click player round one) whose followers walk after their owners' views as drawn; one with no
 * followers is returned as it is. A `click` on the wrapped player, `bind` and `begin` work the walk out again from
 * the tick they change things.
 */
export function createFollowPlayer<P extends Player>(base: P): P {
  const fo = base.followers;
  if (!fo || !fo.list.length) return base;
  const U = fo.unit;
  const key = (id: string): ActorKey | undefined => base.keys.get(id);
  const viewOf = (f: SceneFrame, id: string): ActorView | undefined => {
    const k = key(id);
    return f.actors.find((a) => a.key === k);
  };
  const petKeys = fo.list.map((f) => key(f.id));
  // The wrapped player's frames (each asked for twice: as now and as the tick before).
  const baseFrames = new Map<number, SceneFrame>();
  const bf = (t: number): SceneFrame => {
    let f = baseFrames.get(t);
    if (!f) {
      f = base.frame(t);
      if (baseFrames.size > 16) baseFrames.delete(baseFrames.keys().next().value!);
      baseFrames.set(t, f);
    }
    return f;
  };
  // states.get(t)[i] = follower i on tick t, for ticks first..newest.
  let first = Infinity, newest = -Infinity;
  const states = new Map<number, FollowState[]>();
  const frames = new Map<number, SceneFrame>();
  /** Forget every tick after `from` (-Infinity = all). */
  const reset = (from: number): void => {
    for (const m of [states, frames, baseFrames]) for (const t of [...m.keys()]) if (t > from) m.delete(t);
    if (!states.size) first = Infinity;
    newest = Math.min(newest, from);
  };

  /** Whether an owner's view on a tick puts him down rather than walking him (the renderer snaps him there). */
  const jumped = (v: ActorView, was: ActorView | undefined): boolean =>
    !was || !same(v.prevTile, was.tile) || v.tile.plane !== was.tile.plane
    || (v.moveMode === 'teleport' && !v.forceMove) || (!v.steps?.length && !v.forceMove && span(v.prevTile, v.tile) > 2);

  /** Followers on tick t from the tick before (null = they start here). */
  const step = (t: number, prev: readonly FollowState[] | null): FollowState[] => {
    const f = bf(t), was = bf(t - 1);
    const out: FollowState[] = [];
    // What holds a tile this tick: every other scene actor (its block and the tiles it steps through), the boss, the
    // scene's locs shown.
    const held: (Rect & { readonly key?: ActorKey })[] = [];
    for (const v of f.actors) {
      if (petKeys.includes(v.key)) continue;
      const n = v.size * U;
      for (const s of [v.tile, ...(v.steps ?? [])]) held.push({ x: s.x, y: s.y, w: n, h: n, key: v.key });
    }
    const boss = fo.boss();
    if (boss && !f.boss.hidden) {
      const b = f.boss.move?.tile ?? boss;
      held.push({ x: b.x, y: b.y, w: boss.size, h: boss.size });
    }
    for (const l of f.locs) {
      const ft = fo.solid(l);
      if (ft) held.push({ x: ft.tile.x, y: ft.tile.y, w: ft.w, h: ft.h });
    }
    // Hazards (fire, a strike's dust, a marked tile) on the floor this tick or the next: walked round where it can,
    // never a reason to put it down.
    const hot: Rect[] = [];
    const nf = bf(t + 1);
    for (const m of nf.mapAnims) {
      const st = Math.floor(m.startCycle / CYCLES_PER_TICK);
      if (m.height === 0 && t >= st - 1 && t < st + FOLLOW_HAZARD_TICKS) hot.push({ x: m.tile.x, y: m.tile.y, w: U, h: U });
    }
    for (const k of [...f.marks, ...nf.marks]) hot.push({ x: k.tile.x, y: k.tile.y, w: k.size * U, h: k.size * U });
    fo.list.forEach((fl, i) => {
      const v = viewOf(f, fl.owner), last = prev?.[i];
      const hit = (s: Tile, a: Rect): boolean => s.x < a.x + a.w && s.x + U > a.x && s.y < a.y + a.h && s.y + U > a.y;
      // The floor, the boss and the scene's locs (a rock, a tree): never stood on, whatever the actors do.
      const ground = (s: Tile): boolean => {
        for (let x = 0; x < U; x++) for (let y = 0; y < U; y++) if (!fo.open(fl.id, s.x + x, s.y + y)) return false;
        return !held.some((a) => a.key === undefined && hit(s, a));
      };
      const free = (s: Tile): boolean => ground(s)
        && !held.some((a) => a.key !== undefined && a.key !== v?.key && hit(s, a))
        && !hot.some((a) => hit(s, a))
        && !out.some((o) => [o.tile, ...o.steps].some((q) => hit(s, { x: q.x, y: q.y, w: U, h: U })));
      if (!v || !viewOf(f, fl.id)) {
        // Not shown (nor is he): it keeps its tile.
        out.push({ tile: last?.tile ?? fl.home, steps: [], jump: false, mover: null });
        return;
      }
      // Where he is drawn: at the start of the tick (what it heads for) and on every tile through it (never stood on).
      const own = ownerTick(last?.mover ?? null, v, t);
      // Where he walks next tick (the scene's next step; a later click works the walk out again): cleared now, so he
      // is not drawn walking through it.
      const ahead = viewOf(bf(t + 1), fl.owner);
      const next = ahead && same(ahead.prevTile, v.tile) ? [...(ahead.steps ?? []), ahead.tile] : [];
      const ownerWas = viewOf(was, fl.owner);
      // Put down beside him: at home where that is beside him (a loop restart), else the side nearest where it was;
      // with no side clear (rocks round him), the nearest clear tile round him; none = not drawn.
      const putDown = (): void => {
        const sides = [at(v.tile, -U, 0), at(v.tile, U, 0), at(v.tile, 0, -U), at(v.tile, 0, U)];
        const from = last?.tile ?? fl.home;
        sides.sort((a, b) => Number(!same(a, fl.home)) - Number(!same(b, fl.home)) || span(a, from) - span(b, from));
        const body = { x: v.tile.x, y: v.tile.y, w: v.size * U, h: v.size * U };
        let tile = sides.find(free);
        for (let d = 1; !tile && d <= FOLLOW_SEARCH; d++) {
          for (let dx = -d; dx <= d; dx++) {
            for (let dy = -d; dy <= d; dy++) {
              const c = at(v.tile, dx, dy);
              if (Math.max(Math.abs(dx), Math.abs(dy)) === d && !hit(c, body) && free(c) && (!tile || span(c, from) < span(tile, from))) tile = c;
            }
          }
        }
        out.push(tile
          ? { tile, steps: [], jump: !!last && !last.hidden && !same(tile, last.tile), mover: own.mover }
          : { tile: last?.tile ?? fl.home, steps: [], jump: false, mover: own.mover, hidden: true });
      };
      if (!last || last.hidden || !ownerWas || jumped(v, ownerWas) || span(last.tile, v.tile) > FOLLOW_TELEPORT) {
        putDown();
        return;
      }
      // His speed this tick: one tile walking, two running; after an exact move it runs.
      const moved = v.forceMove ? 2 : Math.max(v.steps?.length ?? 0, span(v.prevTile, v.tile));
      const budget = U > 1 ? 2 : Math.max(1, Math.min(2, moved));
      const steps = followStep(last.tile, own.start, [...own.drawn, ...(v.steps ?? []), ...next, v.tile], U, budget, free);
      // Left on ground it cannot stand on (a loc shown on its tile) or under him with no way aside: put down again.
      const end = steps.at(-1) ?? last.tile;
      if (!ground(end) || hit(end, { x: v.tile.x, y: v.tile.y, w: v.size * U, h: v.size * U })) {
        putDown();
        return;
      }
      out.push({ tile: steps.at(-1) ?? last.tile, steps, jump: false, mover: own.mover });
    });
    return out;
  };

  const stateAt = (t: number): readonly FollowState[] => {
    const s0 = fo.start();
    // Before the scene plays it stands beside him, where it is put.
    if (t < s0) return step(t, null);
    // The walk runs from the scene's first tick, so ticks asked in any order agree; an ask far past the last (a long
    // hidden tab) starts it again there.
    if (!states.size || t > newest + FOLLOW_CATCH_UP) {
      states.clear();
      first = newest = t - s0 > FOLLOW_CATCH_UP ? t : s0;
      states.set(first, step(first, first === s0 ? step(s0 - 1, null) : null));
    }
    if (t < first) return states.get(first)!;
    for (let k = newest + 1; k <= t; k++) {
      states.set(k, step(k, states.get(k - 1)!));
      newest = k;
      if (states.delete(k - FOLLOW_KEEP)) first = k - FOLLOW_KEEP + 1;
    }
    return states.get(t)!;
  };

  const out = Object.create(base) as P;
  const inner = base as unknown as { click?: (tick: number, order: unknown) => boolean };
  Object.assign(out, {
    frame(tick: number): SceneFrame {
      const hit = frames.get(tick);
      if (hit) return hit;
      const f = bf(tick);
      const now = stateAt(tick), before = stateAt(tick - 1);
      const actors = f.actors.filter((a) => !now[petKeys.indexOf(a.key)]?.hidden).map((a) => {
        const i = petKeys.indexOf(a.key);
        if (i < 0) return a;
        const s = now[i]!, p = before[i]!;
        const moving = s.steps.length > 0;
        const from = s.steps.length > 1 ? s.steps[s.steps.length - 2]! : p.tile;
        const { steps: _steps, forceMove: _force, ...rest } = a;
        return {
          ...rest, tile: s.tile, prevTile: p.tile, moveMode: s.jump ? 'teleport' : moving ? (s.steps.length > 1 ? 'run' : 'walk') : 'none',
          ...(moving ? { steps: s.steps } : {}),
          orientation: moving ? stepDirection(s.tile.x - from.x, s.tile.y - from.y, a.orientation) : a.orientation,
          // Walking it faces its way, standing its owner.
          facing: moving ? null : key(fo.list[i]!.owner) ?? null,
        } satisfies ActorView;
      });
      const g: SceneFrame = { ...f, actors };
      if (frames.size > 16) frames.delete(frames.keys().next().value!);
      frames.set(tick, g);
      return g;
    },
    begin(tick: number): void {
      base.begin(tick);
      reset(-Infinity);
    },
    bind(...a: never[]): void {
      base.bind(...a);
      reset(-Infinity);
    },
    ...(inner.click ? {
      click(tick: number, order: unknown): boolean {
        const done = inner.click!(tick, order);
        if (done) reset(tick);
        return done;
      },
    } : {}),
  });
  return out;
}
