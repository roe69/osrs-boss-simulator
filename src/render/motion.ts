// Client-side actor motion, run per client cycle as the client does (docs/facing.md 2-4): pick the target
// orientation, walk the queued waypoints at the client's speeds, choose the movement seq, turn toward the
// target. Behaviour is the game client's; the code is our own. Positions are fine local units of the footprint centre.

import { TILE_UNITS, angleTo, forceMoveAt, type ActorKey, type ActorView, type Tile, type WorldSnapshot } from '../shared';

/**
 * Footprint centre (local units) of an actor under forced movement at a cycle: a straight line from its
 * forceMove.from tile to its tile (the game's exact move). Null = no forced movement.
 */
export function forcedPoint(a: ActorView, cycle: number, baseX: number, baseY: number): [number, number] | null {
  const f = a.forceMove;
  if (!f) return null;
  const k = forceMoveAt(f, cycle);
  const x = f.from.x + (a.tile.x - f.from.x) * k, y = f.from.y + (a.tile.y - f.from.y) * k;
  return [(x - baseX) * TILE_UNITS + a.size * 64, (y - baseY) * TILE_UNITS + a.size * 64];
}

/** A movement seq of the actor's own set (move or turn); a stale one from an older form must not pose its model. */
export function ownMoveSeq(seq: number, s: MoveSeqs): boolean {
  return seq !== -1 && (seq === s.stand || seq === s.walk || seq === s.back || seq === s.left || seq === s.right || seq === s.run
    || seq === s.runBack || seq === s.runLeft || seq === s.runRight || seq === s.turnLeft || seq === s.turnRight);
}

/** Player turn speed per cycle (Actor constructor); npcs use their def's op 103 (default 32). */
export const PLAYER_TURN = 32;
/** Waypoints the client keeps (capped at 9; a new step drops the oldest). */
export const MAX_PATH = 9;
/** A waypoint further than this (either axis) is snapped to, not walked. */
const SNAP_DISTANCE = 288;
/** Snap everything when the clock jumps further than this (tab hidden, run restart). */
const MAX_CATCH_UP = 300;

/** Movement seqs of an actor, -1 = none (player BAS / npc def ops 13-17, 114). */
export interface MoveSeqs {
  readonly stand: number;
  readonly walk: number;
  readonly back: number;
  readonly left: number;
  readonly right: number;
  readonly run: number;
  readonly runBack: number;
  readonly runLeft: number;
  readonly runRight: number;
  readonly turnLeft: number;
  readonly turnRight: number;
}

/** What the motion needs to know about an actor besides its view. */
export interface MoverInfo {
  readonly seqs: MoveSeqs;
  /** JAU11 per cycle; 0 = never turns. */
  readonly turnSpeed: number;
  /** Npc def op 109 (false = no turning slowdown, other queue speeds); players true. */
  readonly rotates: boolean;
  /**
   * The action seq playing at `cycle` as [startCycle, precedenceAnimating, priority] with the client's -1
   * defaults resolved, or null when none plays (seq not started, or ended).
   */
  action(cycle: number): readonly [number, number, number] | null;
}

interface Waypoint {
  readonly x: number;
  readonly y: number;
  readonly run: boolean;
}

/** One actor's client-side state. */
export class Mover {
  x: number;
  y: number;
  /** Queued waypoints, [0] = the one being walked. */
  readonly path: Waypoint[] = [];
  /** Orientation drawn and aimed at. */
  current: number;
  target: number;
  /** Cycles spent turning. */
  turnCycles = 0;
  /** Cycles an anim held movement. */
  held = 0;
  /** Steps queued when the current action seq started. */
  heldQueue = 0;
  /** Movement seq chosen this cycle. */
  seq: number;
  facingEntity = false;
  /** Tile of the last waypoint (or snap), to chain the next tick's steps. */
  end: Tile;
  actionStart = -1;

  constructor(x: number, y: number, end: Tile, orientation: number, seq: number) {
    this.x = x;
    this.y = y;
    this.end = end;
    this.current = this.target = orientation & 2047;
    this.seq = seq;
  }

  /** Jump to a point: no walk, queue cleared. */
  snap(x: number, y: number, end: Tile): void {
    this.x = x;
    this.y = y;
    this.end = end;
    this.path.length = 0;
    this.held = this.heldQueue = 0;
  }

  /** Queue a step: at the cap the oldest waypoint is dropped. */
  push(x: number, y: number, run: boolean, end: Tile): void {
    if (this.path.length >= MAX_PATH) this.path.shift();
    this.path.push({ x, y, run });
    this.end = end;
  }
}

/** Direction of the next waypoint from a fine position, one of 8; -1 when standing on it. */
export function waypointDirection(x: number, y: number, wx: number, wy: number): number {
  if (x < wx) return y < wy ? 1280 : y > wy ? 1792 : 1536;
  if (x > wx) return y < wy ? 768 : y > wy ? 256 : 512;
  return y < wy ? 1024 : y > wy ? 0 : -1;
}

/** Fine units per cycle toward the next waypoint. */
export function moveSpeed(m: Mover, info: MoverInfo): number {
  const n = m.path.length;
  let v = 4;
  if (info.rotates) {
    if (m.target !== m.current && !m.facingEntity && info.turnSpeed !== 0) v = 2;
    if (n > 2) v = 6;
    if (n > 3) v = 8;
  } else {
    if (n > 1) v = 6;
    if (n > 2) v = 8;
  }
  if (m.held > 0 && n > 1) v = 8;
  return m.path[0]?.run ? v << 1 : v;
}

/** An action seq that freezes movement: precedence (op 9) with steps queued before it, priority (op 10) after. */
function blocked(m: Mover, action: readonly [number, number, number] | null): boolean {
  if (!action) return false;
  return m.heldQueue > 0 ? action[1] === 0 : action[2] === 0;
}

function popStep(m: Mover): void {
  m.path.shift();
  if (m.heldQueue > 0) m.heldQueue--;
}

/** Move along the queue for a fraction of a cycle (called per frame). */
export function advance(m: Mover, info: MoverInfo, cycles: number, action: readonly [number, number, number] | null): void {
  if (m.path.length === 0 || blocked(m, action)) return;
  let left = cycles;
  while (m.path.length > 0 && left > 0) {
    const w = m.path[0]!;
    const v = moveSpeed(m, info);
    const d = v * left;
    let rest = 0;
    if (m.x < w.x) {
      m.x += d;
      if (m.x > w.x) {
        rest = (m.x - w.x) / v;
        m.x = w.x;
      }
    } else if (m.x > w.x) {
      m.x -= d;
      if (m.x < w.x) {
        rest = (w.x - m.x) / v;
        m.x = w.x;
      }
    }
    // The client's y overshoot terms come out negative, so only an x overshoot carries to the next step.
    if (m.y < w.y) {
      m.y = Math.min(m.y + d, w.y);
    } else if (m.y > w.y) {
      m.y = Math.max(m.y - d, w.y);
    }
    left = rest;
    if (Math.trunc(m.x) === w.x && Math.trunc(m.y) === w.y) popStep(m);
  }
}

/**
 * One client cycle for one actor : target orientation, movement seq, turn.
 * `faceAt` = the faced actor's position (always applies, also while moving); `faceAngle` = the engine's
 * orientation, used as the server face angle while no steps are queued.
 */
export function cycleStep(
  m: Mover, info: MoverInfo, cycle: number, faceAt: readonly [number, number] | null, faceAngle: number,
): void {
  const action = info.action(cycle);
  if (action && action[0] !== m.actionStart) {
    m.actionStart = action[0];
    m.heldQueue = m.path.length;
  }
  const hold = blocked(m, action);
  const ix = Math.trunc(m.x), iy = Math.trunc(m.y);
  let t = -1;
  m.facingEntity = faceAt !== null;
  if (faceAt) {
    const a = angleTo(ix, iy, Math.trunc(faceAt[0]), Math.trunc(faceAt[1]), -1);
    t = a === -1 ? m.target : a;
  } else if (m.path.length === 0) {
    t = faceAngle;
  }
  if (t === -1 && m.path.length > 0 && !hold) t = waypointDirection(ix, iy, m.path[0]!.x, m.path[0]!.y);
  if (t !== -1) m.target = t & 2047;

  walkCycle(m, info, hold);
  turnCycle(m, info);
}

function walkCycle(m: Mover, info: MoverInfo, hold: boolean): void {
  const s = info.seqs;
  if (m.path.length === 0) {
    m.held = 0;
    m.seq = s.stand;
    return;
  }
  if (hold) {
    m.held++;
    m.seq = s.stand;
    return;
  }
  const w = m.path[0]!;
  if (Math.max(Math.abs(w.x - m.x), Math.abs(w.y - m.y)) > SNAP_DISTANCE) {
    m.x = w.x;
    m.y = w.y;
    popStep(m);
    m.seq = s.stand;
    return;
  }
  let delta = (m.target - m.current) & 2047;
  if (delta > 1024) delta -= 2048;
  let seq = s.back;
  if (delta >= -256 && delta <= 256) seq = s.walk;
  else if (delta >= 256 && delta < 768) seq = s.right;
  else if (delta >= -768 && delta <= -256) seq = s.left;
  if (seq === -1) seq = s.walk;
  const v = moveSpeed(m, info);
  if (m.held > 0 && m.path.length > 1) m.held--;
  if (v >= 8) {
    if (seq === s.walk && s.run !== -1) seq = s.run;
    else if (seq === s.back && s.runBack !== -1) seq = s.runBack;
    else if (seq === s.left && s.runLeft !== -1) seq = s.runLeft;
    else if (seq === s.right && s.runRight !== -1) seq = s.runRight;
  }
  if (Math.trunc(m.x) === w.x && Math.trunc(m.y) === w.y) popStep(m);
  m.seq = seq;
}

function turnCycle(m: Mover, info: MoverInfo): void {
  const diff = (m.target - m.current) & 2047;
  if (diff === 0) {
    m.turnCycles = 0;
    return;
  }
  const speed = info.turnSpeed;
  m.turnCycles++;
  const dir = diff > 1024 ? -1 : 1;
  m.current += speed * dir;
  let turning = true;
  if (diff < speed || diff > 2048 - speed) {
    m.current = m.target;
    turning = false;
  }
  const s = info.seqs;
  if (speed > 0 && m.seq === s.stand && (m.turnCycles > 25 || turning)) {
    const t = dir === -1 ? s.turnLeft : s.turnRight;
    m.seq = t !== -1 ? t : s.walk;
  }
  m.current &= 2047;
}

/**
 * The steps of one tick from prevTile to tile when the snapshot carries no waypoints: one tile = a walk step,
 * two = run steps through the tile one diagonal-first step away. Null = too far to walk (snap).
 */
export function inferSteps(from: Tile, to: Tile): Tile[] | null {
  const dx = to.x - from.x, dy = to.y - from.y;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  if (n === 0) return [];
  if (n === 1) return [to];
  if (n === 2) return [{ x: from.x + Math.sign(dx), y: from.y + Math.sign(dy), plane: to.plane }, to];
  return null;
}

const sameTile = (a: Tile, b: Tile): boolean => a.x === b.x && a.y === b.y && a.plane === b.plane;

/**
 * One tick's view into an actor's mover, as the client takes a server update: snapped (a teleport, another plane, a
 * tick it never saw, too far to walk, or `all`), else its steps queued. `centre` = a tile's footprint centre.
 */
export function ingestView(m: Mover, a: ActorView, centre: (t: Tile) => [number, number], all = false): void {
  if (all || a.moveMode === 'teleport' || a.tile.plane !== m.end.plane) {
    m.snap(...centre(a.tile), a.tile);
    return;
  }
  if (sameTile(a.tile, m.end)) return;
  if (!sameTile(a.prevTile, m.end)) {
    // A tick this renderer never saw: restart from where the server had it.
    m.snap(...centre(a.prevTile), a.prevTile);
  }
  const steps = a.steps && a.steps.length > 0 ? a.steps : inferSteps(a.prevTile, a.tile);
  if (!steps) {
    m.snap(...centre(a.tile), a.tile);
    return;
  }
  const run = steps.length === 2;
  for (const s of steps) m.push(...centre(s), run, s);
}

/** Every actor's mover, fed one snapshot per tick and advanced per frame. */
export class Motion {
  private readonly movers = new Map<ActorKey, Mover>();
  private tick = -1;
  private at = NaN;

  get(key: ActorKey): Mover | undefined {
    return this.movers.get(key);
  }

  clear(): void {
    this.movers.clear();
    this.tick = -1;
    this.at = NaN;
  }

  /** Feed the snapshot (once per tick) and run the client cycles up to `cycle`. Base = scene SW world tile. */
  update(snap: WorldSnapshot, cycle: number, baseX: number, baseY: number, info: (a: ActorView) => MoverInfo): void {
    const centre = (a: ActorView, t: Tile): [number, number] => [
      (t.x - baseX) * TILE_UNITS + a.size * 64, (t.y - baseY) * TILE_UNITS + a.size * 64,
    ];
    const infos = new Map<ActorKey, MoverInfo>();
    for (const a of snap.actors) infos.set(a.key, info(a));
    const jump = !Number.isFinite(this.at) || cycle < this.at - 1 || cycle - this.at > MAX_CATCH_UP;
    // An actor that comes into the snapshot part way through a tick (a scene growing in) gets its mover at once, aimed
    // at what it faces; read raw, its orientation is the scene's own default (toward the viewer) until the next tick.
    const fresh = snap.actors.some((a) => !this.movers.has(a.key));
    if (snap.tick !== this.tick || jump || fresh) {
      this.tick = snap.tick;
      this.ingest(snap, centre, infos, jump);
    }
    if (jump) this.at = cycle;
    let t = this.at;
    while (t < cycle) {
      const boundary = Math.floor(t) + 1;
      const end = Math.min(boundary, cycle);
      for (const a of snap.actors) {
        const m = this.movers.get(a.key), inf = infos.get(a.key);
        if (m && inf) advance(m, inf, end - t, inf.action(end));
      }
      t = end;
      if (end === boundary) {
        for (const a of snap.actors) {
          const m = this.movers.get(a.key), inf = infos.get(a.key);
          if (!m || !inf) continue;
          const f = a.facing ? this.movers.get(a.facing) : undefined;
          cycleStep(m, inf, boundary, f && f !== m ? [f.x, f.y] : null, a.orientation);
        }
      }
    }
    this.at = Math.max(this.at, cycle);
  }

  private ingest(
    snap: WorldSnapshot, centre: (a: ActorView, t: Tile) => [number, number], infos: Map<ActorKey, MoverInfo>, all: boolean,
  ): void {
    const seen = new Set<ActorKey>();
    const added: ActorView[] = [];
    for (const a of snap.actors) {
      seen.add(a.key);
      const [x, y] = centre(a, a.tile);
      let m = this.movers.get(a.key);
      if (!m) {
        m = new Mover(x, y, a.tile, a.orientation, infos.get(a.key)!.seqs.stand);
        this.movers.set(a.key, m);
        added.push(a);
        continue;
      }
      ingestView(m, a, (t) => centre(a, t), all);
    }
    // New actors and the spawn's instant flag: aim at once, no turn. An npc whose def turn speed is 0 (Duke Sucellus,
    // the Hueycoatl) never turns in the game: it keeps its own orientation (the spawn's), whatever it faces.
    for (const a of snap.actors) {
      if (!added.includes(a) && !a.instantTurn) continue;
      const m = this.movers.get(a.key)!, f = a.facing && infos.get(a.key)!.turnSpeed !== 0 ? this.movers.get(a.facing) : undefined;
      const o = f && f !== m ? angleTo(Math.trunc(m.x), Math.trunc(m.y), Math.trunc(f.x), Math.trunc(f.y), -1) : -1;
      m.current = m.target = o !== -1 ? o : a.orientation & 2047;
    }
    for (const k of [...this.movers.keys()]) if (!seen.has(k)) this.movers.delete(k);
  }
}
