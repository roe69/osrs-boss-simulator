// Lowerniel Drakan (docs/bosses/drakan.md): phase 1 spear combos, wide stab and swipe; phase 2 blood waves from twelve
// portals, blood strikes and magic; phase 3 blood pools, lightning and afterimage lunges, then the last stand.
// The player's dodges are the game's exact moves on the tick of the click (data.ts DODGE): a jab's two dodge tiles, a
// roll through a head-on wave, a roll sideways out of a lunge; every other click walks.

import type {
  ActorRef, EncounterContext, EncounterInstance, HitSpec, InputPacket, NpcController, NpcState, Prayer, Tile,
} from '../../shared';
import { Collision } from '../../shared';
import {
  ATTACK, BAND, BLINK, BLINK_TILE, BOLT, BOLT_FLIGHT, BOLT_PROJ_OFFSET, BOLT_SPAWN, DEATH, DODGE, DRAKAN_START, DUST_DELAY, FADE_OVERLAY,
  FADE, FLOOD, FOLLOW_AFTER, HAZARD_AREA, HEAL_SHARE, HIT, JAB_TILES, LIGHTNING, LUNGE, NPC, P1_CLOCK, PHASE2, PHASE2_HP,
  PHASE3_HP, PLAYER_CAP, PLAYER_START, POOL, PORTAL_BATCH, PORTALS, PUNISH, ROTATION, ROTATION_RANK, ROTATION_THEN, SEQ,
  SIZE, SOUND, SPIN_CALL_FAST, SPIN_CALL_SLOW, SPIN_RING, SPIN_SOUND_EARLY, SPOT, STAB_BACK, STAB_DELAY, STAB_FRONT,
  STRIKE, SWIPE_DELAY, SWIPE_TILES, TEMPO, WAVE, WAVE_FLIGHT, WAVE_PROJ, WAVE_ROWS, WAVE_SHORT, WAVE_WINDOW, WAVES,
  WINDOW_HP, X_SWIPE, drakanSpawn, local, tile, type RotEntry, type RotKey, type Tempo,
} from './data';

const PLAYER: ActorRef = { kind: 'player', pid: 0 };
const PROTECT: readonly Prayer[] = ['protect_from_magic', 'protect_from_missiles', 'protect_from_melee'];
const key = (x: number, y: number): number => x * 65536 + y;
const same = (a: Tile, b: Tile): boolean => a.x === b.x && a.y === b.y;
/** Labels of the hits that turn the overhead prayer off as they land (B t31411, C t1009, A t2369). */
const PRAYER_OFF_HITS = new Set(['Blood wave', 'Blood pool', 'Lightning']);

export type Move = 'L' | 'R' | 'S';
/** One attack; `facing` (JAU11 cardinal) and `at` (his SW tile) only from a replay script. */
export type Attack =
  | { readonly kind: 'melee' }
  | { readonly kind: 'magic' }
  | { readonly kind: 'combo'; readonly moves: readonly Move[]; readonly tempo: Tempo; readonly facing?: number; readonly follow?: boolean }
  | { readonly kind: 'stab' | 'swipe'; readonly facing?: number; readonly hand?: Move };
export type Stage = 'fight' | 'waves' | 'lunges' | 'final' | 'dead';

/**
 * Replay script entry by tick: an attack he starts (`at` = his SW tile then); at a phase-out, the window's length
 * (OUT to IN); at an IN, `at` alone = the tile he comes back on; at a lunge's image tick, the first image's direction
 * (index into the eight directions from north, clockwise) and the turn (1 clockwise).
 */
export interface ScriptEntry {
  readonly attack?: Attack;
  readonly at?: Tile;
  readonly window?: number;
  readonly lunge?: { readonly dir: number; readonly turn: 1 | -1 };
}

export interface DrakanInstance extends EncounterInstance {
  /** The boss npc while he is on the roof, else null. */
  readonly boss: NpcState | null;
  readonly phase: 1 | 2 | 3;
  readonly stage: Stage;
  /** Tiles struck this tick (jab, spin, stab, swipe, lunge), world tiles. */
  readonly struck: readonly Tile[];
  /** Replay hooks: his attacks and window choices by tick (his own picks are skipped then). */
  script: Map<number, ScriptEntry> | null;
}

/** One wave: its charge's start tick + appear, and the one lane that met the player (`at` = the tick it stops). */
interface Wave { readonly side: 'N' | 'S' | 'E'; readonly start: number; hit: boolean; stop: { lane: number; at: number } | null }
/** A pool: hits from `from` (its idle shows), gone at `until`; the flood's last until the waves end. */
interface Pool { readonly tile: Tile; readonly from: number; readonly until: number }

/** Cardinal facing (JAU11) from his footprint toward a tile: the axis with the larger gap. */
function facingToward(sw: Tile, t: Tile): number {
  const cx = sw.x + (SIZE - 1) / 2, cy = sw.y + (SIZE - 1) / 2;
  const dx = t.x - cx, dy = t.y - cy;
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 512 : 1536;
  return dy < 0 ? 0 : 1024;
}

/** World tile of [ahead, lane] for a size-2 boss at `sw` facing `f` (data.ts JAB_TILES). */
export function frameTile(sw: Tile, f: number, ahead: number, lane: number): Tile {
  switch (f) {
    case 512: return { x: sw.x - ahead, y: sw.y + lane, plane: sw.plane };
    case 1536: return { x: sw.x + 1 + ahead, y: sw.y + lane, plane: sw.plane };
    case 0: return { x: sw.x + lane, y: sw.y - ahead, plane: sw.plane };
    default: return { x: sw.x + lane, y: sw.y + 1 + ahead, plane: sw.plane };
  }
}

/** Lane of the jabbing hand: facing west the right hand is north (lane 1), facing east south (0), south west (0), north east (1). */
export function handLane(f: number, move: 'L' | 'R'): number {
  const right = f === 512 || f === 1024 ? 1 : 0;
  return move === 'R' ? right : 1 - right;
}

export function jabTiles(sw: Tile, f: number, move: 'L' | 'R'): Tile[] {
  const lane = handLane(f, move);
  return JAB_TILES.map(([a, l]) => frameTile(sw, f, a, l === 0 ? lane : 1 - lane));
}

/** Rows a tile lies ahead of his front (1 = touching it). */
export function aheadOf(sw: Tile, f: number, t: Tile): number {
  return f === 512 ? sw.x - t.x : f === 1536 ? t.x - sw.x - 1 : f === 0 ? sw.y - t.y : t.y - sw.y - 1;
}

const step = (f: number): [number, number] => (f === 512 ? [-1, 0] : f === 1536 ? [1, 0] : f === 0 ? [0, -1] : [0, 1]);

/** The eight directions from north, clockwise seen from above. */
export const DIRS: readonly (readonly [number, number])[] = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];

/** A wave step k (0..5): its start row, front row and direction (+1 = rows rising), and the lane / row of a tile. */
function waveStep(side: 'N' | 'S' | 'E', k: number): { from: number; to: number; dir: number } {
  const dir = side === 'S' ? 1 : -1;
  const to = WAVE_ROWS[side][k]!;
  return { from: to - dir * WAVE.stride, to, dir };
}
const laneRow = (side: 'N' | 'S' | 'E', t: Tile): [number, number] => {
  const [x, y] = local(t);
  return side === 'E' ? [y, x] : [x, y];
};
const laneTile = (side: 'N' | 'S' | 'E', lane: number, row: number): Tile => (side === 'E' ? tile(row, lane) : tile(lane, row));

/** Where he is in his attack lists (data.ts ROTATION): list, unit, entry. */
export interface RotState { key: RotKey; u: number; i: number }

/** The list his phase, stage and hp call for. */
export function rotationBand(phase: 1 | 2 | 3, stage: Stage, hp: number): RotKey {
  if (stage === 'final') return 'final';
  if (phase === 1) return hp < BAND.three ? 'band3' : hp < BAND.two ? 'band2' : 'open';
  return hp < BAND.low ? 'low' : hp < BAND.mid ? 'midFirst' : 'high';
}

/** His next entry: the band is read when a unit starts and only moves to a higher list, which starts at its top. */
export function nextRotEntry(rot: RotState, want: RotKey): RotEntry {
  if (rot.i === 0 && ROTATION_RANK[want] > ROTATION_RANK[rot.key]) Object.assign(rot, { key: want, u: 0 });
  const list = ROTATION[rot.key];
  const e = list[rot.u]![rot.i]!;
  rot.i++;
  if (rot.i >= list[rot.u]!.length) {
    rot.i = 0;
    rot.u++;
    if (rot.u >= list.length) Object.assign(rot, { key: ROTATION_THEN[rot.key] ?? rot.key, u: 0 });
  }
  return e;
}

/** One attack sequence (a combo, or a stab or swipe with its follow-up): whether any of it landed. */
interface Sequence { hit: boolean }

export function createFight(ctx: EncounterContext): DrakanInstance {
  const rng = ctx.world.rng;
  const between = (r: readonly number[]): number => r[0]! + rng.int(r[1]! - r[0]!);
  ctx.placePlayer(PLAYER_START);

  let boss: NpcState | null = ctx.spawnNpc(drakanSpawn());
  let phase: 1 | 2 | 3 = 1;
  let stage: Stage = 'fight';
  let hpKeep = boss.hp;
  let nextAttack = ctx.now + ATTACK.open;
  /** The kind of his last attack (picks the combo call particles in phase 1). */
  let lastKind: Attack['kind'] | null = null;
  /** His attack lists (ROTATION); the next entry once peeked. */
  const rot: RotState = { key: 'open', u: 0, i: 0 };
  let queued: RotEntry | null = null;
  /** Phase 1: the last sequence's end, settled into his next attack once its last hit is read (P1_CLOCK). */
  let clock: { last: number; seq: Sequence; moves: readonly Move[] } | null = null;
  /** Clean sequences in a row (the game's varp 5623; A, B, C). */
  let streak = 0;
  /** Boss events by tick (combo moves, strikes, phase changes), run in his npc tick. */
  let bossQ: { at: number; fn: (n: NpcState, c: EncounterContext) => void }[] = [];
  /** World events by tick, run at the tick's start; `afterQ` after the player's move (lunges read where they end up). */
  let worldQ: { at: number; fn: (c: EncounterContext) => void }[] = [];
  let afterQ: { at: number; fn: (c: EncounterContext) => void }[] = [];
  let struck: Tile[] = [];
  let struckTick = -1;
  const waves: Wave[] = [];
  const pools = new Map<number, Pool>();
  let portals: NpcState[] = [];
  let images: NpcState[] = [];
  let strikeSets = 0;
  let windows = 0;
  let hazards = false;
  let deathTick = -1;
  let ended = false;
  /** Where the player stood at this tick's start (before any dodge or walk). */
  let startTile = ctx.world.player.tile;
  /** This tick's jab and its two dodge tiles (DODGE.safe rows on the other lane, after his step). */
  let jabDodge: { at: number; tiles: readonly Tile[] } | null = null;
  /** The lunge striking at `at`, along (dx, dy). */
  let lungeRoll: { at: number; dx: number; dy: number } | null = null;
  let dodgedAt = -1;
  let rolledAt = -1;
  /** His footprint, blocked to the player's path on his strike ticks (A, B, C: loc 49584 added and removed each, 975 of 975). */
  let blocked: Tile[] = [];
  /** The combo after blood strikes: whether any jab landed (a clean one arms the punish) and its last jab tick. */
  let punishCombo: { hit: boolean; end: number } | null = null;
  let punish = 0;
  /** His phase-out after blood strikes (tell + 10, or the tick after the punish lands). */
  let outAt = -1;
  /** He stands still through this tick (the tick he comes back from the blink: A t1745, runs from the next). */
  let stillUntil = -1;
  let script: Map<number, ScriptEntry> | null = null;

  const bossRef = (): ActorRef => ({ kind: 'npc', index: boss!.index });
  const atB = (at: number, fn: (n: NpcState, c: EncounterContext) => void) => bossQ.push({ at, fn });
  const atW = (at: number, fn: (c: EncounterContext) => void) => worldQ.push({ at, fn });
  const atA = (at: number, fn: (c: EncounterContext) => void) => afterQ.push({ at, fn });

  // Black from the first tick (the fade out ran 2 ticks before his spawn), faded in on T+2.
  ctx.setScreenDarkness(255, 0);
  atW(ctx.now + FADE_OVERLAY.inTick, (c) => c.setScreenDarkness(0, FADE_OVERLAY.cycles));

  const mark = (c: EncounterContext, tiles: readonly Tile[], delay: number) => {
    if (struckTick !== c.now) struck = [];
    struckTick = c.now;
    for (const t of tiles) {
      struck.push(t);
      c.mapAnim(t, SPOT.dust, 0, delay);
    }
  };

  /**
   * A struck-tile hit, read on the player's tile after this tick's dodges and before walking (A t1196: the jab missed
   * the strafe); a landed one marks `seq`.
   */
  const tileHit = (c: EncounterContext, tiles: readonly Tile[], spec: Omit<HitSpec, 'source' | 'target' | 'prayerTick' | 'applyTick'>, later = 0, seq?: Sequence) => {
    const set = new Set(tiles.map((t) => key(t.x, t.y)));
    const when = c.now + later;
    c.queueHitIf({ ...spec, source: bossRef(), target: PLAYER, prayerTick: when, applyTick: when }, () => {
      const p = c.world.player.tile;
      if (!set.has(key(p.x, p.y))) return true;
      if (seq) seq.hit = true;
      return false;
    });
  };

  const footprint = (m: NpcState): Tile[] => [0, 1].flatMap((dx) => [0, 1].map((dy) => ({ ...m.tile, x: m.tile.x + dx, y: m.tile.y + dy })));
  /** Block his footprint to the player's path this tick (not a tile the player stands on); freed after the player moves. */
  const blockUnder = (m: NpcState, c: EncounterContext) => {
    for (const t of footprint(m)) {
      if (same(t, c.world.player.tile) || blocked.some((b) => same(b, t))) continue;
      c.setBlocked(t, true);
      blocked.push(t);
    }
  };

  /** A roof hazard's hit (no source npc, so no heal); `cancel` decides at `at` after that tick's dodges. */
  const envHit = (c: EncounterContext, label: string, r: { readonly min: number; readonly max: number }, at: number, cancel?: () => boolean) => {
    const spec: HitSpec = {
      source: { kind: 'npc', index: -1 }, target: PLAYER, style: 'typeless', maxHit: r.max, minHit: r.min, prayerTick: at, applyTick: at,
      accuracy: 'always', blockedByPrayer: false, capped: false, label,
    };
    if (cancel) c.queueHitIf(spec, cancel);
    else c.queueHit(spec);
  };

  // ---- dodges ----

  /** The player's exact move onto `to` from `delay` to `end` cycles (strafe 14239 or roll 14238). */
  const dodge = (c: EncounterContext, to: Tile, seq: number, delay: number, end: number) => {
    c.forceMovePlayer(to, delay, end - delay, { seq, lockUntil: c.now });
    dodgedAt = c.now;
    if (seq === SEQ.roll) rolledAt = c.now;
  };
  const walkable = (c: EncounterContext, t: Tile): boolean => (c.world.collision.flags(t.x, t.y, t.plane) & Collision.BlockMovementFull) === 0;
  const cheb = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

  /** A combo dodge: on a jab tick a click on one of its two dodge tiles 1 or 2 tiles away (DODGE; A t1196, t1302). */
  const comboDodge = (c: EncounterContext, to: Tile): boolean => {
    if (jabDodge?.at !== c.now || !jabDodge.tiles.some((t) => same(t, to)) || !walkable(c, to)) return false;
    const d = cheb(c.world.player.tile, to);
    if (d !== 1 && d !== 2) return false;
    dodge(c, to, d === 1 ? SEQ.strafe : SEQ.roll, 0, d === 1 ? DODGE.strafe : DODGE.roll);
    return true;
  };

  /** A lunge roll: on the strike tick a click far enough sideways of the lunge rolls onto it (DODGE.lunge). */
  const lungeDodge = (c: EncounterContext, to: Tile): boolean => {
    if (lungeRoll?.at !== c.now || !walkable(c, to)) return false;
    const p = c.world.player.tile;
    const rx = to.x - p.x, ry = to.y - p.y;
    const along = Math.abs(rx * lungeRoll.dx + ry * lungeRoll.dy), side = Math.abs(rx * lungeRoll.dy - ry * lungeRoll.dx);
    if (side < DODGE.lunge.side || side <= along || cheb(p, to) > DODGE.lunge.reach) return false;
    dodge(c, to, SEQ.roll, DODGE.lunge.delay, DODGE.lunge.end);
    return true;
  };

  // ---- combos ----


  const callSpot = (move: Move, fast: boolean, slow: boolean): number[] => {
    if (move === 'S') return [...(fast ? SPIN_CALL_FAST : SPIN_CALL_SLOW)];
    // A left-arm particle calls a right jab (A t1193).
    if (move === 'R') return [slow ? SPOT.callLeftSlow : SPOT.callLeft];
    return [slow ? SPOT.callRightSlow : SPOT.callRight];
  };
  /** The call's sound: the left-arm one for a right jab (A t1193: 3909 with 11756). */
  const callSound = (move: Move): number => (move === 'S' ? SOUND.callSpin : move === 'R' ? SOUND.callLeft : SOUND.callRight);

  /** Cycles each move is called at (from the first tell tick's start) and the tell seq delays. */
  const callPlan = (a: Extract<Attack, { kind: 'combo' }>): { at: number[]; tellDelay: readonly number[] } => {
    const tempo = TEMPO[a.tempo];
    if (a.tempo === 'follow') return { at: tempo.calls.slice(0, a.moves.length), tellDelay: [tempo.tellDelay[a.moves.length - 1] ?? 0] };
    // The last N slots of the tempo's call cycles; a fourth move is called at 0 (A t1341).
    const calls = tempo.calls.slice(Math.max(0, tempo.calls.length - a.moves.length));
    return { at: a.moves.length > calls.length ? [...Array(a.moves.length - calls.length).fill(0), ...calls] : calls, tellDelay: tempo.tellDelay };
  };

  /**
   * His combo step toward the player's tile at the tick start (A, B, C: 321 combos): forward min(2, ahead - 1) (1 ahead
   * none 418 of 418, 2 one 205 of 205, 3-4 two 149 of 150), plus a tile sideways when the player is off both his lanes
   * (8 of 8); none with the player level with or under him; never on a spin or after a last spin (A t1273, t1274).
   */
  const close = (m: NpcState, c: EncounterContext, face: number) => {
    const p = c.world.player.tile;
    const ahead = aheadOf(m.tile, face, p);
    if (ahead >= 1) {
      const ew = face === 512 || face === 1536;
      const lat = ew ? p.y - m.tile.y : p.x - m.tile.x;
      const side = lat < 0 ? -1 : lat > 1 ? 1 : 0;
      const [fx, fy] = step(face);
      const [sx, sy] = ew ? [0, side] : [side, 0];
      let to = m.tile, n = 0, fwd = Math.min(2, ahead - 1);
      const go = (dx: number, dy: number): boolean => {
        if (!c.world.collision.canStep({ ...to, size: SIZE }, dx, dy)) return false;
        to = { ...to, x: to.x + dx, y: to.y + dy };
        n++;
        return true;
      };
      if (side !== 0 && (fwd > 0 ? go(fx + sx, fy + sy) : go(sx, sy)) && fwd > 0) fwd--;
      while (fwd > 0 && go(fx, fy)) fwd--;
      if (n > 0) c.moveNpc(m, to, n > 1 ? 'run' : 'walk');
    }
    c.faceAngle(m, face, true);
  };

  const startCombo = (n: NpcState, c: EncounterContext, a: Extract<Attack, { kind: 'combo' }>, f: number, seq: Sequence = { hit: false }) => {
    const T = c.now;
    const tempo = TEMPO[a.tempo];
    // The slow call particles: phase 1 combos after a melee, stab or swipe, or with a spin (A: 268 of 268).
    const slowIds = phase === 1 && (a.moves.includes('S') || lastKind === 'melee' || lastKind === 'stab' || lastKind === 'swipe');
    const fastIds = phase > 1 || !slowIds;
    const plan = callPlan(a);
    // One sound per call at its cycle and one at the ready glow's, all sent with the first tell (A t1193, t1216, t717);
    // a stab's or swipe's follow-up has none of its own (they ride on that tell, aoe()).
    if (a.tempo !== 'follow') {
      a.moves.forEach((mv, j) => c.soundAt(n.tile, callSound(mv), 15, Math.max(0, plan.at[j]! - (mv === 'S' && fastIds ? SPIN_SOUND_EARLY : 0))));
      c.soundAt(n.tile, SOUND.ready, 15, tempo.tellTicks * 30);
    }
    // He turns to the player on tell and ready ticks only; the ready tick's facing holds through every move (A, B, C:
    // 316 of 321 combos).
    let lock = f;
    for (let i = 0; i < tempo.tellTicks; i++) {
      atB(T + i, (m, cc) => {
        close(m, cc, i === 0 ? f : facingToward(m.tile, cc.world.player.tile));
        cc.playSeq({ kind: 'npc', index: m.index }, SEQ.tell, plan.tellDelay[i] ?? 0);
        a.moves.forEach((mv, j) => {
          const cyc = plan.at[j]! - i * 30;
          if (cyc < 0 || cyc >= 30) return;
          for (const s of callSpot(mv, phase > 1, slowIds)) cc.spotAnim({ kind: 'npc', index: m.index }, s, 0, cyc);
        });
        if (tempo.tellTicks === 1 && a.tempo !== 'follow') {
          cc.spotAnim({ kind: 'npc', index: m.index }, SPOT.ready, 0, 30);
          cc.spotAnim({ kind: 'npc', index: m.index }, SPOT.glow, 0, 30);
        }
      });
    }
    const R = T + tempo.tellTicks;
    atB(R, (m, cc) => {
      lock = facingToward(m.tile, cc.world.player.tile);
      close(m, cc, lock);
      cc.playSeq({ kind: 'npc', index: m.index }, SEQ.ready);
      if (tempo.tellTicks > 1 || a.tempo === 'follow') {
        cc.spotAnim({ kind: 'npc', index: m.index }, SPOT.ready, 0);
        cc.spotAnim({ kind: 'npc', index: m.index }, SPOT.glow, 0);
      }
    });
    a.moves.forEach((mv, j) => {
      atB(R + 1 + j, (m, cc) => {
        const ref: ActorRef = { kind: 'npc', index: m.index };
        if (mv === 'S') {
          // A spin never moves him (114 of 114).
          cc.faceAngle(m, lock, true);
          cc.playSeq(ref, SEQ.spin);
          cc.spotAnim(ref, SPOT.spin, 0);
          const ring = (SPIN_RING[lock] ?? SPIN_RING[512]!).map(([dx, dy]) => ({ x: m.tile.x + dx, y: m.tile.y + dy, plane: m.tile.plane }));
          mark(cc, ring, DUST_DELAY.spin);
          tileHit(cc, ring, { style: 'melee', meleeType: 'slash', maxHit: HIT.spin.max, minHit: HIT.spin.min, accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Drakan spin' }, 1, seq);
          blockUnder(m, cc);
          return;
        }
        close(m, cc, lock);
        cc.playSeq(ref, mv === 'L' ? SEQ.jabLeft : SEQ.jabRight);
        cc.spotAnim(ref, mv === 'L' ? SPOT.jabLeft : SPOT.jabRight, 0);
        const tiles = jabTiles(m.tile, lock, mv);
        mark(cc, tiles, DUST_DELAY.strike);
        // A player under him is hit too (B t31995, t32092, t33983).
        tileHit(cc, [...tiles, ...footprint(m)], {
          style: 'melee', meleeType: 'stab', maxHit: HIT.jab.max, minHit: HIT.jab.min, prayed: { minHit: HIT.jab.min, maxHit: HIT.jab.prayedMax },
          accuracy: 'always', blockedByPrayer: true, capped: true, label: 'Drakan jab',
        }, 0, seq);
        const other = 1 - handLane(lock, mv);
        jabDodge = { at: cc.now, tiles: DODGE.safe.map((r) => frameTile(m.tile, lock, r, other)) };
        blockUnder(m, cc);
      });
    });
    const last = R + a.moves.length;
    // One more step after a last jab, then the chase (A t1199, t1208; none after a last spin, t1274).
    atB(last + 1, (m, cc) => {
      if (a.moves[a.moves.length - 1] !== 'S') close(m, cc, lock);
      cc.face(m, PLAYER);
    });
    if (phase === 1) {
      // Settled once a last spin's hit is read (P1_CLOCK; every gap is 3 or more).
      clock = { last, seq, moves: a.moves };
      nextAttack = Number.MAX_SAFE_INTEGER;
    } else {
      nextAttack = T + ATTACK.afterCombo + Math.max(0, a.moves.length - 3);
    }
    return last;
  };

  /** Phase 1: his next attack from the last sequence's outcome and the clean streak (P1_CLOCK). */
  const settle = () => {
    const s = clock!;
    clock = null;
    streak = s.seq.hit ? 0 : streak + 1;
    const four = s.moves.length === 4, spin2 = s.moves.indexOf('S') === 1;
    const gap = s.seq.hit
      ? (four ? (spin2 ? P1_CLOCK.hitSpin2 : P1_CLOCK.hitSpin3) : P1_CLOCK.hit)
      : (four && spin2 ? P1_CLOCK.cleanSpin2 : P1_CLOCK.clean) - (streak >= P1_CLOCK.streak[0]! ? 1 : 0);
    nextAttack = s.last + gap;
  };

  // ---- other attacks ----

  /** One step to a side of the player, never onto them; straight steps first (A t1580: west, not onto the corner). */
  const stepIn = (m: NpcState, c: EncounterContext) => {
    const p = { ...c.world.player.tile, size: 1 };
    // Score: into melee reach first (A t1490 steps diagonally to land beside the player), then nearer, straight first.
    const score = (t: Tile, diag: boolean) => (c.world.inMeleeRange({ ...t, size: SIZE }, p) ? 0 : 10) + c.world.distance({ ...t, size: SIZE }, p) + (diag ? 0.5 : 0);
    let best: Tile | null = null, bestD = score(m.tile, false);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      if (!c.world.collision.canStep({ ...m.tile, size: SIZE }, dx, dy)) continue;
      const t = { ...m.tile, x: m.tile.x + dx, y: m.tile.y + dy };
      if (p.x >= t.x && p.x < t.x + SIZE && p.y >= t.y && p.y < t.y + SIZE) continue;
      const d = score(t, dx !== 0 && dy !== 0);
      if (d < bestD) {
        best = t;
        bestD = d;
      }
    }
    if (best) c.moveNpc(m, best, 'walk');
  };

  const meleeGap = (n: NpcState): number => {
    if (phase === 1) return P1_CLOCK.melee - P1_CLOCK.streak.filter((s) => streak >= s).length;
    if (stage === 'final') return between(ATTACK.meleeFinal);
    return n.hp > BAND.mid ? ATTACK.meleeHigh : ATTACK.meleeLow;
  };

  const melee = (n: NpcState, c: EncounterContext) => {
    // Out of reach on his turn he steps in and stabs on the same tick (A t1211, t1460, t1550).
    if (!c.world.inMeleeRange({ ...n.tile, size: SIZE }, { ...c.world.player.tile, size: 1 })) stepIn(n, c);
    c.face(n, PLAYER);
    c.playSeq({ kind: 'npc', index: n.index }, SEQ.melee);
    c.queueHit({
      source: { kind: 'npc', index: n.index }, target: PLAYER, style: 'melee', meleeType: 'stab', maxHit: HIT.melee.max,
      prayed: { minHit: HIT.melee.prayedMin, maxHit: HIT.melee.prayedMax }, prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true,
      capped: true, label: 'Drakan melee',
    });
    nextAttack = c.now + meleeGap(n);
  };

  /** A blood bolt's spawn spot on him (any of six) and its projectile, the spot's id + 7 (A t1674, t1763). */
  const bolt = (c: EncounterContext, n: NpcState, delay: number, end: number) => {
    const ref: ActorRef = { kind: 'npc', index: n.index };
    const spot = BOLT_SPAWN[rng.int(BOLT_SPAWN.length - 1)]!;
    c.spotAnim(ref, spot, 0, delay);
    c.projectile({ spotAnimId: spot + BOLT_PROJ_OFFSET, source: ref, sourceTile: n.tile, target: PLAYER, startCycle: BOLT.start + delay, endCycle: end, ...BOLT_FLIGHT, progress: 0 });
    c.soundAt(n.tile, SOUND.bolts, 15, 11 + delay);
  };

  const magic = (n: NpcState, c: EncounterContext) => {
    const ref: ActorRef = { kind: 'npc', index: n.index };
    c.playSeq(ref, SEQ.magic);
    bolt(c, n, 0, BOLT.end);
    const land = c.now + BOLT.land; // A t1763 -> 1766
    c.queueHit({
      source: ref, target: PLAYER, style: 'magic', maxHit: HIT.magic.max, prayerTick: land, applyTick: land, accuracy: 'roll',
      blockedByPrayer: true, capped: true, label: 'Drakan blood bolt', onRoll: () => c.spotAnim(PLAYER, SPOT.boltImpact, 0),
    });
    nextAttack = c.now + ATTACK.magic;
  };

  /** Fade his model out to 122 at `delay` cycles and back in at the next tick's start (A t1192 / 1193, t1361 / 1362). */
  const fadeBlink = (n: NpcState, c: EncounterContext, delay: number) => {
    c.fadeNpc(n, 0, FADE.to, delay, FADE.cycles);
    atW(c.now + 1, (cc) => {
      if (boss === n && !n.dead) cc.fadeNpc(n, FADE.to, 0, 0, FADE.cycles);
    });
  };

  /** Wide stab or swipe, then a one- or two-jab follow-up on one hand (A t1362, t1979). */
  const aoe = (n: NpcState, c: EncounterContext, kind: 'stab' | 'swipe', f: number, given?: Move) => {
    const T = c.now;
    const ref = (m: NpcState): ActorRef => ({ kind: 'npc', index: m.index });
    c.faceAngle(n, f, true);
    c.playSeq(ref(n), kind === 'stab' ? SEQ.stabTell : SEQ.swipeTell);
    const hitAt = T + (kind === 'stab' ? STAB_DELAY : SWIPE_DELAY);
    const followAt = hitAt + (kind === 'stab' ? FOLLOW_AFTER.stab[phase > 1 ? 1 : 0] : FOLLOW_AFTER.swipe);
    const hand: Move = given ?? (rng.int(1) === 0 ? 'L' : 'R');
    const moves: Move[] = phase > 1 ? [hand, hand] : [hand];
    // The follow-up's call and ready sounds are sent with this tell, at their cycles from it (A t1357, t1426).
    const follow = TEMPO.follow;
    moves.forEach((mv, j) => c.soundAt(n.tile, callSound(mv), 15, (followAt - T) * 30 + follow.calls[j]!));
    c.soundAt(n.tile, SOUND.ready, 15, (followAt + 1 - T) * 30);
    const seq: Sequence = { hit: false };
    // One chase step to stand side-on to the player, any of 8 ways: on the stab's tick (15 of 34, none when already
    // side-on), the swipe's last two ticks (22 of 33); the tiles are drawn from where he ends (A, B, C: 34 + 33 of 34 + 33).
    const chase = (m: NpcState, cc: EncounterContext) => {
      const p = cc.world.player.tile;
      const under = p.x >= m.tile.x && p.x < m.tile.x + SIZE && p.y >= m.tile.y && p.y < m.tile.y + SIZE;
      if (!under && !cc.world.inMeleeRange({ ...m.tile, size: SIZE }, { ...cc.world.player.tile, size: 1 })) stepIn(m, cc);
    };
    atB(hitAt - 1, (m, cc) => {
      if (kind === 'swipe') chase(m, cc);
      cc.spotAnim(ref(m), SPOT.glow, 0);
    });
    atB(hitAt, (m, cc) => {
      chase(m, cc);
      blockUnder(m, cc);
      if (kind === 'stab') {
        const p = cc.world.player.tile;
        // He faces the player's side as he stabs; the line stays on the tell's facing (A t1361: 20 of 28).
        cc.faceAngle(m, facingToward(m.tile, p), true);
        cc.playSeq(ref(m), SEQ.stab);
        cc.spotAnim(ref(m), SPOT.stab, 0, 7);
        fadeBlink(m, cc, FADE.stab);
        const front = STAB_FRONT.map(([a, l]) => frameTile(m.tile, f, a, l));
        const back = STAB_BACK.map(([a, l]) => frameTile(m.tile, f, a, l));
        mark(cc, front, DUST_DELAY.strike);
        mark(cc, back, DUST_DELAY.back);
        const spec = { style: 'melee' as const, meleeType: 'stab' as const, maxHit: HIT.stab.max, minHit: HIT.stab.min, accuracy: 'always' as const, blockedByPrayer: false, capped: true, label: 'Drakan wide stab' };
        tileHit(cc, front, spec, 0, seq);
        tileHit(cc, back, spec, 0, seq);
      } else {
        // Its tiles stay round the tell's front even when he turned to the player (A t1491: tell south, swipe faces west).
        cc.faceAngle(m, facingToward(m.tile, cc.world.player.tile), true);
        cc.playSeq(ref(m), SEQ.swipe);
        const tiles = SWIPE_TILES.map(([a, l]) => frameTile(m.tile, f, a, l));
        mark(cc, tiles, DUST_DELAY.strike);
        tileHit(cc, tiles, { style: 'melee', meleeType: 'slash', maxHit: HIT.swipe.max, minHit: HIT.swipe.min, accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Drakan swipe' }, 0, seq);
      }
    });
    atB(followAt, (m, cc) => {
      const f2 = facingToward(m.tile, cc.world.player.tile);
      startCombo(m, cc, { kind: 'combo', moves, tempo: 'follow', follow: true }, f2, seq);
    });
    nextAttack = followAt + ATTACK.afterCombo;
  };

  // ---- attack choice ----

  const jabs = (k: number): Move[] => Array.from({ length: k }, () => (rng.int(1) === 0 ? 'L' : 'R'));
  const other = (m: Move): Move => (m === 'L' ? 'R' : 'L');
  /**
   * Hands alternating round a spin 2nd or 3rd (A, B, C: 3 moves LSR / RLS / LRS / RSL 33 of 33, 4 moves LSRL / RSLR /
   * LRSL / RLSR 36 of 36).
   */
  const spinCombo = (at: 1 | 2, n: 3 | 4): Move[] => {
    const a: Move = rng.int(1) === 0 ? 'L' : 'R';
    const hands = [a, other(a), a].slice(0, n - 1);
    return [...hands.slice(0, at), 'S', ...hands.slice(at)];
  };

  const entryAttack = (e: RotEntry): Attack => {
    switch (e) {
      case 'M': return { kind: 'melee' };
      case 'Mg': return { kind: 'magic' };
      case 'C2': return { kind: 'combo', moves: jabs(2), tempo: 'fast' };
      case 'C3': {
        const a: Move = rng.int(1) === 0 ? 'L' : 'R';
        return { kind: 'combo', moves: [a, other(a), ...jabs(1)], tempo: phase === 1 ? 'slow' : 'mid' };
      }
      case 'C3S': return { kind: 'combo', moves: spinCombo(rng.int(1) === 0 ? 1 : 2, 3), tempo: 'slow' };
      case 'ST': return { kind: 'stab' };
      case 'SW': return { kind: 'swipe' };
      case 'X': return { kind: rng.int(X_SWIPE[1] - 1) < X_SWIPE[0] ? 'swipe' : 'stab' };
      case 'C3f': {
        const a: Move = rng.int(1) === 0 ? 'L' : 'R';
        return { kind: 'combo', moves: [a, other(a), ...jabs(1)], tempo: 'fast3' };
      }
      case 'C4a': return { kind: 'combo', moves: spinCombo(1, 4), tempo: 'mid' };
      case 'C4b': return { kind: 'combo', moves: spinCombo(2, 4), tempo: 'mid' };
      case 'C4': return { kind: 'combo', moves: spinCombo(rng.int(1) === 0 ? 1 : 2, 4), tempo: 'mid' };
      default: return { kind: rng.int(1) === 0 ? 'stab' : 'swipe' };
    }
  };

  const nextEntry = (n: NpcState): RotEntry => nextRotEntry(rot, rotationBand(phase, stage, n.hp));

  /** The next entry is a melee (he steps in for it rather than running). */
  const meleeNext = (n: NpcState): boolean => {
    queued ??= nextEntry(n);
    return queued === 'M';
  };

  /** His pick: the recorded lists by hp band (ROTATION). */
  const pick = (n: NpcState): Attack => {
    const e = queued ?? nextEntry(n);
    queued = null;
    return entryAttack(e);
  };

  const perform = (n: NpcState, c: EncounterContext, a: Attack) => {
    const f = ('facing' in a && a.facing !== undefined) ? a.facing : facingToward(n.tile, c.world.player.tile);
    if (a.kind === 'melee') melee(n, c);
    else if (a.kind === 'magic') magic(n, c);
    else if (a.kind === 'combo') startCombo(n, c, a, f);
    else aoe(n, c, a.kind, f, a.hand);
    lastKind = a.kind;
  };

  // ---- leaving and returning ----

  /** Phase out now (14313 + 3929), gone next tick; `sound` = 11757 at 6 (A: absent after a stage's last strikes). */
  const goOut = (n: NpcState, c: EncounterContext, sound: boolean) => {
    const ref: ActorRef = { kind: 'npc', index: n.index };
    c.playSeq(ref, SEQ.phaseOut);
    c.spotAnim(ref, SPOT.phaseOut, 0);
    if (sound) c.soundAt(n.tile, SOUND.ready, 15, 6);
    bossQ = [];
    atW(c.now + 1, (cc) => {
      if (boss !== n || n.dead) return;
      hpKeep = n.hp;
      cc.despawnNpc(n);
      boss = null;
      bossQ = [];
    });
  };

  /** Back on the roof (14314 + 3930, facing the player); `sound` = 11757 at 6, absent on the returns to (16,9). */
  const comeBack = (c: EncounterContext, at: Tile, sound: boolean) => {
    boss = c.spawnNpc(drakanSpawn(at, hpKeep));
    c.playSeq(bossRef(), SEQ.phaseIn);
    c.spotAnim(bossRef(), SPOT.phaseIn, 0);
    if (sound) c.soundAt(at, SOUND.ready, 15, 6);
    c.setTarget(boss, PLAYER);
    c.face(boss, PLAYER);
  };

  /** A walkable roof spot 4-8 tiles from the player, for his return (A, B, C: 4..10, most 4-6). */
  const nearTile = (c: EncounterContext): Tile => {
    const p = local(c.world.player.tile);
    const free = (x: number, y: number) => [0, 1].every((dx) => [0, 1].every((dy) => {
      const t = tile(x + dx, y + dy);
      return (c.world.collision.flags(t.x, t.y, t.plane) & Collision.BlockMovementFull) === 0;
    }));
    for (let i = 0; i < 60; i++) {
      const x = p[0] + rng.int(16) - 8, y = p[1] + rng.int(16) - 8;
      if (Math.max(Math.abs(x - p[0]), Math.abs(y - p[1])) >= 4 && x >= 0 && y >= 0 && x <= 15 && y <= 15 && free(x, y)) return tile(x, y);
    }
    return tile(Math.max(0, Math.min(15, p[0] + 5)), Math.max(0, Math.min(15, p[1])));
  };

  /**
   * Blood strikes at IN (A t1673..1689): back, then a tick later the cast with four self-hits and six bolts while he
   * walks in (walk, walk, then runs), the slow L R L / R L R combo 5 ticks after the cast, out 10 after its tell.
   */
  const strikes = (c: EncounterContext) => {
    comeBack(c, script?.get(c.now)?.at ?? nearTile(c), true);
    const cast = c.now + 1;
    const toward = (m: NpcState, cc: EncounterContext, k: number) => {
      for (let i = 0; i < k; i++) {
        if (cc.world.inMeleeRange({ ...m.tile, size: SIZE }, { ...cc.world.player.tile, size: 1 })) return;
        cc.stepToward(m, cc.world.player.tile);
      }
    };
    STRIKE.chase.forEach((k, i) => atB(cast + i, (m, cc) => {
      toward(m, cc, k);
      cc.face(m, PLAYER);
    }));
    atB(cast, (m, cc) => {
      const ref: ActorRef = { kind: 'npc', index: m.index };
      cc.playSeq(ref, SEQ.magic, 18);
      const [lo, hi] = strikeSets++ === 0 ? [STRIKE.sacrifice.firstMin, STRIKE.sacrifice.firstMax] : [STRIKE.sacrifice.min, STRIKE.sacrifice.max];
      for (let i = 0; i < STRIKE.sacrifice.hits; i++) cc.damageNpc(m, lo + rng.int(hi - lo), ref);
      const land = cc.now + STRIKE.land;
      STRIKE.boltDelays.forEach((d, i) => {
        bolt(cc, m, d, STRIKE.boltEnd + i);
        cc.queueHit({
          source: ref, target: PLAYER, style: 'magic', maxHit: HIT.bolt.max, prayerTick: land, applyTick: land, accuracy: 'roll',
          blockedByPrayer: true, capped: true, label: 'Drakan blood strike',
        });
      });
      // The impact on the player: late in the tick before the land and early in it (A: 16 of 16).
      atW(land - 1, (c2) => c2.spotAnim(PLAYER, SPOT.boltImpact, 0, 29));
      atW(land, (c2) => c2.spotAnim(PLAYER, SPOT.boltImpact, 0, 3));
    });
    const tell = cast + STRIKE.comboAfter;
    atB(tell, (m, cc) => {
      const given = script?.get(tell)?.attack;
      const a: Move = rng.int(99) < STRIKE.firstHand ? 'L' : 'R';
      const moves = given?.kind === 'combo' ? given.moves : [a, other(a), a];
      const last = startCombo(m, cc, { kind: 'combo', moves, tempo: 'slow' }, facingToward(m.tile, cc.world.player.tile));
      punishCombo = { hit: false, end: last };
      // A combo with no jab landed arms the punish for the player's next hit (W; A t630, t2254).
      atB(last + 1, () => {
        if (punishCombo && !punishCombo.hit) punish = phase === 2 && windows === 1 ? PUNISH.first : PUNISH.later;
      });
      outAt = tell + STRIKE.leaveAfter;
    });
    nextAttack = tell;
  };

  /** His phase-out after blood strikes: the hp then picks another window or the closing blink. */
  const outAfterStrikes = (n: NpcState, c: EncounterContext) => {
    outAt = -1;
    punish = 0;
    punishCombo = null;
    const more = n.hp >= (phase === 2 ? WINDOW_HP.p2 : WINDOW_HP.p3);
    // 11757 only when another wave window follows (A: absent at every blink and phase 3's post-strike exits).
    goOut(n, c, phase === 2 && more);
    if (!more) blink(c);
    else if (phase === 2) waveWindow(c.now, false);
    else lungeWindow(c.now);
  };

  /** The closing blink (A t1742..1745): out, gone with the flood, portals despawn, back at (16,9) 3 ticks after. */
  const blink = (c: EncounterContext) => {
    const T = c.now;
    atW(T + 1, (cc) => {
      if (phase !== 2) return;
      for (const p of pools.values()) {
        cc.stopSpotAnim(p.tile, SPOT.poolIdle);
        cc.mapAnim(p.tile, SPOT.poolDespawn, 0);
      }
      pools.clear();
      waves.length = 0;
    });
    atW(T + 2, (cc) => {
      for (const p of portals) cc.playSeq({ kind: 'npc', index: p.index }, SEQ.portalDespawn);
    });
    atW(T + BLINK.back, (cc) => {
      for (const p of portals) cc.despawnNpc(p);
      portals = [];
      comeBack(cc, BLINK_TILE, false);
      stillUntil = cc.now;
      if (phase === 3) {
        stage = 'final';
        Object.assign(rot, { key: 'final', u: 0, i: 0 });
        queued = null;
        nextAttack = cc.now + BLINK.firstP3;
      } else {
        stage = 'fight';
        nextAttack = cc.now + between(BLINK.firstP2);
      }
    });
  };

  // ---- phase 2: waves ----

  const startPhase2 = (n: NpcState, c: EncounterContext) => {
    phase = 2;
    stage = 'waves';
    const t0 = c.now;
    bossQ = [];
    c.playSeq({ kind: 'npc', index: n.index }, SEQ.obliterate, 32);
    c.soundAt(n.tile, SOUND.obliterate, 5, 47);
    c.soundAt(tile(14, 8), SOUND.open1, 15, 65);
    c.soundAt(tile(14, 8), SOUND.open2, 15, 65);
    // Portals over three ticks (5 or 7, then 2-4, then the rest), each invisible until it fades in a tick later.
    const all = (['N', 'S', 'E'] as const).flatMap((side) => PORTALS[side].map(([x, y]) => ({ side, at: tile(x, y) })));
    for (let i = all.length - 1; i > 0; i--) {
      const j = rng.int(i);
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    const first = PORTAL_BATCH.first[rng.int(1)]!;
    const second = first === 5 ? 3 + rng.int(1) : 2 + rng.int(1);
    [all.slice(0, first), all.slice(first, first + second), all.slice(first + second)].forEach((batch, b) => {
      atW(t0 + 1 + b, (cc) => {
        for (const { side, at } of batch) {
          const p = cc.spawnNpc({
            npcId: NPC.portal, name: 'Portal', combatLevel: 0, tile: at, size: 2, standSeq: SEQ.portalStand, walkSeq: SEQ.portalStand,
            orientation: side === 'N' ? 0 : side === 'S' ? 1024 : 512, combat: { hitpoints: 50, attack: 1, strength: 1, defence: 0, ranged: 1, magic: 1, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 4 },
            attackable: false, blocksNpcs: false,
          });
          cc.fadeNpc(p, 255, 255, 0, 0);
          portals.push(p);
          atW(cc.now + 1, (c2) => {
            const d = rng.int(29);
            c2.playSeq({ kind: 'npc', index: p.index }, SEQ.portalSpawn, d);
            c2.fadeNpc(p, 255, 0, d, 1);
            c2.soundAt(at, SOUND.pool, 30, d);
          });
        }
      });
    });
    // The flood: 134 tiles over +2..+14 (none at +6), each spawn spot at 7..32 cycles, its idle 2 ticks on (A t1605..1617).
    const ticks: number[] = [];
    for (let t = PHASE2.flood[0]!; t <= PHASE2.flood[1]!; t++) if (t !== PHASE2.floodSkip) ticks.push(t);
    for (const [y, x0, x1] of FLOOD) {
      for (let x = x0; x <= x1; x++) {
        const t = tile(x, y);
        atW(t0 + ticks[rng.int(ticks.length - 1)]!, (cc) => {
          const d = 7 + rng.int(25);
          spawnPool(cc, t, d, Number.MAX_SAFE_INTEGER);
        });
      }
    }
    atB(t0 + PHASE2.out, (m, cc) => {
      goOut(m, cc, true);
      cc.soundAt(tile(13, 13), SOUND.open1, 15, 20);
      cc.soundAt(tile(13, 13), SOUND.open2, 15, 20);
      waveWindow(cc.now, true);
    });
  };

  /** A wave window from his phase-out: charges on the script until 5 ticks before he is back with blood strikes. */
  const waveWindow = (out: number, first: boolean) => {
    windows++;
    stage = 'waves';
    const len = script?.get(out)?.window ?? between(first ? WAVE_WINDOW.first : WAVE_WINDOW.later);
    const back = out + len;
    const start = out + (first ? WAVE_WINDOW.firstCharge : WAVE_WINDOW.laterCharge);
    for (const [off, side] of WAVES) if (start + off <= back - WAVE_WINDOW.stopBefore) atW(start + off, (c) => chargeWave(c, side));
    atW(back, strikes);
  };

  const chargeWave = (c: EncounterContext, side: 'N' | 'S' | 'E') => {
    for (const [x, y] of PORTALS[side]) {
      for (let i = 0; i < 4; i++) {
        const to = side === 'N' ? tile(x + i - 1, 17) : side === 'S' ? tile(x + i - 1, -1) : tile(17, y + i - 1);
        c.projectileToTile({ spotAnimId: WAVE_PROJ.charge, source: { kind: 'npc', index: -1 }, sourceTile: tile(x + 1, y + 1), targetTile: to, startCycle: 0, endCycle: 90, startHeight: 155, endHeight: 0, slope: WAVE_FLIGHT.slope, progress: 0 });
      }
    }
    // One charge sound at a portal and one on its edge row (A t1620: 11654 at 0, 11982 at 60).
    const [px, py] = PORTALS[side][rng.int(3)]!;
    const off = rng.int(3) - 1;
    c.soundAt(tile(px, py), SOUND.charge, 30, 0);
    c.soundAt(side === 'N' ? tile(px + off, 17) : side === 'S' ? tile(px + off, -1) : tile(17, py + off), SOUND.chargeEdge, 30, 60);
    waves.push({ side, start: c.now + WAVE.appear, hit: false, stop: null });
  };

  /** A lane is still running at step k: in the span, not stopped, not one of the lanes that ran out a step early. */
  const laneLive = (w: Wave, k: number, lane: number): boolean => {
    const [lo, hi] = w.side === 'E' ? WAVE.spanE : WAVE.span;
    if (lane < lo || lane > hi || w.stop) return false;
    return k < WAVE.steps - 1 || !WAVE_SHORT[w.side].includes(lane);
  };

  const waveHit = (c: EncounterContext, w: Wave, lane: number, stopAt: number, splat: number) => {
    w.hit = true;
    w.stop = { lane, at: stopAt };
    envHit(c, 'Blood wave', HIT.wave, splat);
  };

  /**
   * Same-tick wave hits (A, B, C: 45 lane stops, 28 hits): a player who did not roll and stood 1 or 2 rows past the
   * step's start row is hit as it passes (B t33037, C t394). Read after this tick's dodges, before walking.
   */
  const waveHitsNow = (c: EncounterContext) => {
    for (const w of waves) {
      const k = c.now - w.start;
      if (k < 0 || k >= WAVE.steps || w.hit) continue;
      const { from, dir } = waveStep(w.side, k);
      c.queueHitIf({
        source: { kind: 'npc', index: -1 }, target: PLAYER, style: 'typeless', maxHit: HIT.wave.max, minHit: HIT.wave.min, prayerTick: c.now, applyTick: c.now,
        accuracy: 'always', blockedByPrayer: false, capped: false, label: 'Blood wave',
      }, () => {
        if (w.hit || rolledAt === c.now) return true;
        const [lane, row] = laneRow(w.side, c.world.player.tile);
        const d = (row - from) * dir;
        if ((d !== 1 && d !== 2) || !laneLive(w, k, lane)) return true;
        w.hit = true;
        w.stop = { lane, at: c.now };
        return false;
      });
    }
  };

  /**
   * Later wave hits, read after the player's move: standing still on the new front row (lane stops now, splat next
   * tick: 6 of 6), or a walk or roll ending on the front row or the row behind it (stop and splat next tick: rolls
   * 16 of 20; two or more rows behind is safe, 94 of 94). A wave hits once (B t31447, t32322).
   */
  const waveHitsAfter = (c: EncounterContext) => {
    const p = c.world.player.tile;
    const moved = !same(p, startTile) || rolledAt === c.now;
    for (const w of waves) {
      const k = c.now - w.start;
      if (k < 0 || k >= WAVE.steps || w.hit) continue;
      const { to, dir } = waveStep(w.side, k);
      const [lane, row] = laneRow(w.side, p);
      if (!laneLive(w, k, lane)) continue;
      const e = (row - to) * dir;
      if (!moved && e === 0) waveHit(c, w, lane, c.now, c.now + 1);
      else if (moved && (e === 0 || e === -1)) waveHit(c, w, lane, c.now + 1, c.now + 1);
    }
  };

  /** Each tick a wave runs 3 tiles (A t1624); a lane that met the player shows 3976 that step and is gone after. */
  const drawWaves = (c: EncounterContext) => {
    const src = { kind: 'npc' as const, index: -1 };
    const fly = (id: number, a: Tile, b: Tile, end: number) => c.projectileToTile({ spotAnimId: id, source: src, sourceTile: a, targetTile: b, startCycle: 0, endCycle: end, startHeight: 0, endHeight: 0, slope: WAVE_FLIGHT.slope, progress: 0 });
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i]!;
      const k = c.now - w.start;
      if (k < 0) continue;
      const [lo, hi] = w.side === 'E' ? WAVE.spanE : WAVE.span;
      const last = WAVE_ROWS[w.side][WAVE.steps - 1]!;
      const dir = w.side === 'S' ? 1 : -1;
      for (let lane = lo; lane <= hi; lane++) {
        if (w.stop && w.stop.lane === lane && w.stop.at < c.now) continue;
        const stopping = w.stop?.lane === lane && w.stop.at === c.now;
        if (k >= WAVE.steps) {
          // Run out one tile past the last row (0..10), then back to the far side's portals (A t1629; none for E).
          const a = laneTile(w.side, lane, last), b = laneTile(w.side, lane, last + dir);
          if (WAVE_SHORT[w.side].includes(lane)) continue;
          if (stopping) {
            fly(WAVE_PROJ.hit, a, b, WAVE_FLIGHT.hit);
            c.soundAt(a, SOUND.waveHit, 5, 0);
            continue;
          }
          fly(WAVE_PROJ.end, a, b, WAVE_FLIGHT.end);
          if (w.side !== 'E') {
            const far = PORTALS[w.side === 'N' ? 'S' : 'N'][Math.min(3, Math.max(0, Math.floor((lane + 1) / 4)))]!;
            c.projectileToTile({ spotAnimId: WAVE_PROJ.charge, source: src, sourceTile: b, targetTile: tile(far[0] + 1, far[1] + 1), startCycle: WAVE_FLIGHT.back.start, endCycle: WAVE_FLIGHT.back.end, startHeight: WAVE_FLIGHT.back.from, endHeight: WAVE_FLIGHT.back.to, slope: WAVE_FLIGHT.back.slope, progress: 0 });
          }
          continue;
        }
        const { from, to } = waveStep(w.side, k);
        const a = laneTile(w.side, lane, from);
        if (stopping) {
          fly(WAVE_PROJ.hit, a, laneTile(w.side, lane, to), WAVE_FLIGHT.hit);
          c.soundAt(a, SOUND.waveHit, 5, 0);
        } else if (k === WAVE.steps - 1 && WAVE_SHORT[w.side].includes(lane)) {
          fly(WAVE_PROJ.end, a, laneTile(w.side, lane, from + dir), WAVE_FLIGHT.end);
        } else {
          fly(k === 0 ? WAVE_PROJ.spawn : WAVE_PROJ.move, a, laneTile(w.side, lane, to), 30);
        }
      }
      if (k >= WAVE.steps) waves.splice(i, 1);
    }
  };

  /**
   * A wave roll (DODGE.wave): a click whose main axis is a head-on wave's, its front (this tick's start row) 1-5 tiles
   * from the player in one of its live lanes, rolls 3 tiles along that axis toward the click (A t1630 vs t1645).
   */
  const waveDodge = (c: EncounterContext, to: Tile): boolean => {
    const p = c.world.player.tile;
    const dx = to.x - p.x, dy = to.y - p.y;
    if (Math.abs(dx) === Math.abs(dy)) return false;
    const xAxis = Math.abs(dx) > Math.abs(dy);
    const headOn = waves.some((w) => {
      const k = c.now - w.start;
      if ((w.side === 'E') !== xAxis || k < 0 || k >= WAVE.steps) return false;
      const { from, dir } = waveStep(w.side, k);
      const [lane, row] = laneRow(w.side, p);
      const d = (row - from) * dir;
      return d >= DODGE.wave.near[0]! && d <= DODGE.wave.near[1]! && laneLive(w, k, lane);
    });
    if (!headOn) return false;
    const sx = xAxis ? Math.sign(dx) : 0, sy = xAxis ? 0 : Math.sign(dy);
    let cur = p;
    for (let i = 0; i < DODGE.wave.tiles && c.world.collision.canStep({ ...cur, size: 1 }, sx, sy); i++) cur = { ...cur, x: cur.x + sx, y: cur.y + sy };
    if (same(cur, p)) return false;
    dodge(c, cur, SEQ.roll, DODGE.wave.delay, DODGE.wave.end);
    return true;
  };

  // ---- pools (the phase 2 flood and phase 3's) ----

  /** A pool: spawn spot at `delay`, its idle from 2 ticks on (delay - 1) until `until` (A t1605, t2223). */
  const spawnPool = (c: EncounterContext, t: Tile, delay: number, until: number) => {
    const idle = POOL.idleAfter * 30 + delay - 1;
    c.mapAnim(t, SPOT.poolSpawn, 0, delay);
    c.mapAnim(t, SPOT.poolIdle, 0, idle, until === Number.MAX_SAFE_INTEGER ? 600 * 30 : (until - c.now) * 30 - idle);
    pools.set(key(t.x, t.y), { tile: t, from: c.now + POOL.idleAfter, until });
  };

  /** A pool popped by the player or an afterimage (3859; B t31437, B3 t33586). */
  const popPool = (c: EncounterContext, k: number) => {
    const p = pools.get(k);
    if (!p) return;
    pools.delete(k);
    c.stopSpotAnim(p.tile, SPOT.poolIdle);
    c.mapAnim(p.tile, SPOT.poolPop, 0);
  };

  /**
   * A pool hits once, then pops (A, B, C: 6 hits, a second tick on it nothing): read on the player's tile after this
   * tick's dodges, before walking (a roll onto one is hit that tick, a run the next: B t31437, t31450).
   */
  const poolHits = (c: EncounterContext) => {
    if (pools.size === 0) return;
    envHit(c, 'Blood pool', HIT.pool, c.now, () => {
      const p = c.world.player.tile;
      const k = key(p.x, p.y);
      const q = pools.get(k);
      if (!q || q.from > c.now) return true;
      popPool(c, k);
      c.soundAt(p, SOUND.poolHit, 6, 0);
      return false;
    });
  };

  // ---- phase 3: lunges ----

  const startPhase3 = (n: NpcState, c: EncounterContext) => {
    phase = 3;
    stage = 'lunges';
    hpKeep = n.hp;
    goOut(n, c, true);
    atW(c.now + 1, () => {
      hazards = true;
    });
    lungeWindow(c.now);
  };

  /** A lunge window from his phase-out (42..67 ticks): lunges every 4..13 ticks from +12..14, none in the last 7. */
  const lungeWindow = (out: number) => {
    stage = 'lunges';
    const len = script?.get(out)?.window ?? between(LUNGE.window);
    const back = out + len;
    if (script) {
      for (const [t, e] of script) if (e.lunge && t > out && t < back) atA(t, (c) => lunge(c, e.lunge));
    } else {
      for (let t = out + between(LUNGE.first); t <= back - LUNGE.lastBeforeIn; t += between(LUNGE.gap)) atA(t, (c) => lunge(c));
    }
    atW(back, strikes);
  };

  const spawnImage = (c: EncounterContext, t: Tile, face: Tile): NpcState => {
    const n = c.spawnNpc({
      npcId: NPC.afterimage, name: 'Lowerniel Drakan', combatLevel: 1, tile: t, size: 1, standSeq: -1, walkSeq: -1, orientation: 0,
      combat: { hitpoints: 1, attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 4 },
      attackable: false, blocksNpcs: false,
    });
    c.faceTile(n, face, true);
    images.push(n);
    // An afterimage appearing on a pool pops it (B t33586, t34815, C t893, t936).
    popPool(c, key(t.x, t.y));
    return n;
  };

  /**
   * One lunge, run after the player's move on its image tick T (A t2064..2066): three images sweep 90 degrees round
   * the player's tile, two arm-particle holders beside the last; at T + 1 the striker 2 tiles out on that side of the
   * player's tile then; at T + 2 it lunges onto that tile, striking a 3 x 5 strip.
   */
  const lunge = (c: EncounterContext, plan?: { readonly dir: number; readonly turn: 1 | -1 }) => {
    const T = c.now;
    const p = c.world.player.tile;
    const startDir = plan?.dir ?? 2 * rng.int(3);
    const turn = plan?.turn ?? (rng.int(1) === 0 ? 1 : -1);
    const dirs = [0, 1, 2].map((i) => DIRS[(startDir + turn * i + 8) % 8]!);
    // Wings by the sweep: clockwise 3882, counter-clockwise 3883, the last 3884 (A, B, C: 40 of 40).
    const wing = turn > 0 ? SPOT.wingLeft : SPOT.wingRight;
    const sounds: readonly (readonly [number, number])[][] = [[[SOUND.image, 7], [SOUND.imageTail, 9]], [[SOUND.image, 15], [SOUND.imageDiag, 17]], [[SOUND.imageLast, 23], [SOUND.imageTail, 25]]];
    const shown = dirs.map(([dx, dy], i) => {
      const r = i === 1 ? LUNGE.diagRange : LUNGE.imageRange;
      const t = { x: p.x + dx * r, y: p.y + dy * r, plane: p.plane };
      const n = spawnImage(c, t, p);
      const d = LUNGE.imageDelays[i]!;
      c.spotAnim({ kind: 'npc', index: n.index }, i < 2 ? wing : SPOT.wingBack, 0, d);
      c.mapAnim(t, SPOT.dust, 0, d + LUNGE.dustAfter);
      for (const [s, sd] of sounds[i]!) c.soundAt(t, s, 7, sd);
      return n;
    });
    // Beside image 3: 3910 on its left as it faces the player, 3909 on its right, each stepping from a tile nearer the
    // player out to image 3's row at 21 -> 30 cycles (A t2064, t2071).
    const [fx, fy] = dirs[2]!;
    const i3 = shown[2]!.tile;
    const flankers = ([[SPOT.callRight, SOUND.callRight, 1], [SPOT.callLeft, SOUND.callLeft, -1]] as const).map(([spot, sound, side]) => {
      const out = { x: i3.x + fy * side, y: i3.y - fx * side, plane: p.plane };
      const n = spawnImage(c, { ...out, x: out.x - fx, y: out.y - fy }, p);
      c.forceMoveNpc(n, out, LUNGE.flank.delay, LUNGE.flank.cycles);
      c.spotAnim({ kind: 'npc', index: n.index }, spot, 0, LUNGE.flank.delay);
      c.soundAt(out, sound, 7, LUNGE.flank.delay);
      return n;
    });
    atA(T + 1, (cc) => {
      cc.despawnNpc(shown[0]!);
      const anchor = cc.world.player.tile;
      const from = { x: anchor.x + fx * LUNGE.strikeRange, y: anchor.y + fy * LUNGE.strikeRange, plane: anchor.plane };
      const striker = spawnImage(cc, from, anchor);
      // Only a click processed on the strike tick rolls (DODGE.lunge: 17 of 17).
      lungeRoll = { at: T + 2, dx: fx, dy: fy };
      atW(T + 2, (c2) => {
        const ref: ActorRef = { kind: 'npc', index: striker.index };
        c2.spotAnim(ref, SPOT.lunge, 0);
        c2.forceMoveNpc(striker, anchor, 0, LUNGE.move);
        c2.soundAt(from, SOUND.imageLast, 5, 4);
        c2.soundAt(from, SOUND.lunge, 5, 8);
        c2.soundAt(from, SOUND.lungeTail, 5, 9);
        const tiles: Tile[] = [];
        for (let k = 0; k < LUNGE.length; k++) {
          for (let w = -1; w <= 1; w++) tiles.push({ x: from.x - fx * k + (fy !== 0 ? w : 0), y: from.y - fy * k + (fx !== 0 ? w : 0), plane: from.plane });
        }
        mark(c2, tiles, DUST_DELAY.strike);
        const set = new Set(tiles.map((t) => key(t.x, t.y)));
        // Read after a roll, before walking: a run out of the strip is still hit (B t34827, C t895), a roll is not (17 of 17).
        envHit(c2, 'Drakan lunge', HIT.lunge, c2.now, () => !set.has(key(c2.world.player.tile.x, c2.world.player.tile.y)));
        for (const n of [shown[1]!, ...flankers]) c2.despawnNpc(n);
        atW(T + 3, (c3) => c3.despawnNpc(shown[2]!));
        atW(T + 5, (c3) => c3.despawnNpc(striker));
      });
    });
  };

  // ---- phase 3 hazards ----

  const inArea = (x: number, y: number) => x >= HAZARD_AREA.x0 && x <= HAZARD_AREA.x1 && y >= HAZARD_AREA.y0 && y <= HAZARD_AREA.y1;
  const randomTile = (): Tile => tile(HAZARD_AREA.x0 + rng.int(HAZARD_AREA.x1 - HAZARD_AREA.x0), HAZARD_AREA.y0 + rng.int(HAZARD_AREA.y1 - HAZARD_AREA.y0));
  /** How many this tick, from recorded counts of 0, 1 and 2 a tick. */
  const count = (w: readonly number[]): number => {
    let r = rng.int(w[0]! + w[1]! + w[2]! - 1);
    for (let i = 0; i < w.length; i++) {
      if (r < w[i]!) return i;
      r -= w[i]!;
    }
    return 0;
  };

  const hazardTick = (c: EncounterContext) => {
    if (!hazards) return;
    const p = c.world.player.tile;
    for (let i = count(LIGHTNING.perTick); i > 0; i--) {
      const near = rng.int(5) === 0;
      const t = near ? { ...p, x: p.x + rng.int(2 * LIGHTNING.near) - LIGHTNING.near, y: p.y + rng.int(2 * LIGHTNING.near) - LIGHTNING.near } : randomTile();
      const d = rng.int(4);
      c.mapAnim(t, SPOT.shadow, 0, d);
      c.mapAnim(t, SPOT.lightning, 0, d + LIGHTNING.land * 30);
      c.soundAt(t, rng.int(1) ? SOUND.lightningA : SOUND.lightningB, 6, d + LIGHTNING.land * 30);
      // The bolt hits its own tile only, the player's before or after that tick's move (A t2369, t2402).
      atW(c.now + LIGHTNING.land, (cc) => {
        const before = startTile;
        envHit(cc, 'Lightning', HIT.lightning, cc.now, () => !same(cc.world.player.tile, t) && !same(before, t));
      });
    }
    for (let i = count(POOL.perTick); i > 0; i--) {
      let t: Tile;
      let life: number;
      if (rng.int(5) === 0) {
        const r = POOL.near;
        t = { ...p, x: p.x + rng.int(2 * r) - r, y: p.y + rng.int(2 * r) - r };
        life = between(POOL.nearLife);
      } else {
        t = randomTile();
        life = between(POOL.life);
      }
      const [lx, ly] = local(t);
      if (!inArea(lx, ly) || same(t, p) || pools.has(key(t.x, t.y))) continue;
      spawnPool(c, t, POOL.spawnDelay, c.now + life);
      c.soundAt(t, SOUND.pool, 5, 66);
      c.soundAt(t, SOUND.poolB, 5, 66);
    }
    for (const [k, q] of pools) {
      if (q.until > c.now) continue;
      pools.delete(k);
      c.stopSpotAnim(q.tile, SPOT.poolIdle);
      c.mapAnim(q.tile, SPOT.poolDespawn, 0);
    }
  };

  // ---- controller ----

  /** Boss events due this tick, including ones an event adds for this tick (a combo's first tell). */
  const runDue = (n: NpcState, c: EncounterContext) => {
    for (let guard = 0; guard < 8; guard++) {
      const due = bossQ.filter((e) => e.at <= c.now);
      if (due.length === 0) return;
      bossQ = bossQ.filter((e) => e.at > c.now);
      for (const e of due) if (boss === n) e.fn(n, c);
    }
  };

  const controller: NpcController = {
    tick(n, c) {
      if (n.dead) {
        // A tick after the kill his post-combat form and the fade to black; the cutscene 3 after it (A t2472, C t1138).
        if (c.now === deathTick + DEATH.transform) {
          c.transformNpc(n, { npcId: NPC.dead, standSeq: SEQ.deadStand, walkSeq: SEQ.deadWalk });
          c.setScreenDarkness(255, FADE_OVERLAY.cycles);
        }
        if (c.now >= deathTick + DEATH.end && !ended) {
          ended = true;
          hazards = false;
          c.despawnNpc(n);
        }
        return;
      }
      if (c.now === outAt) {
        outAfterStrikes(n, c);
        return;
      }
      if (clock && c.now >= clock.last + 2) settle();
      runDue(n, c);
      if (boss !== n || c.now <= stillUntil) return;
      if (stage !== 'fight' && stage !== 'final') return;
      if (bossQ.length > 0) return;
      const p = c.world.player;
      if (p.dead) return;
      // A phase opens at his next attack slot, never mid-attack (A, B, C: 7 phase 2s, 5 phase 3s).
      if (c.now >= nextAttack && phase === 1 && n.hp < PHASE2_HP) {
        startPhase2(n, c);
        return;
      }
      if (c.now >= nextAttack && phase === 2 && stage === 'fight' && n.hp < PHASE3_HP) {
        startPhase3(n, c);
        return;
      }
      const scripted = script?.get(c.now);
      if (scripted?.attack) {
        if (scripted.at) c.moveNpc(n, scripted.at, 'teleport');
        perform(n, c, scripted.attack);
        runDue(n, c);
        return;
      }
      const me = { ...n.tile, size: SIZE };
      const you = { ...p.tile, size: 1 };
      // A player under him is in reach too: his attacks go on (a jab hits them there, JAB_TILES); stepping toward a tile
      // under his footprint does nothing, so he would never attack again.
      const reach = c.world.inMeleeRange(me, you) || c.world.distance(me, you) === 0;
      if (!reach) {
        if (script) return;
        // A melee turn one step out steps in and stabs (melee()); otherwise he runs at the player (A t1223, t1275).
        if (!(c.now >= nextAttack && meleeNext(n) && c.world.distance(me, you) <= 2)) {
          c.face(n, PLAYER);
          // Two steps a tick, the second only while still out of reach: never onto the player.
          for (let i = 0; i < 2 && !c.world.inMeleeRange({ ...n.tile, size: SIZE }, you); i++) c.stepToward(n, p.tile);
          return;
        }
      }
      if (c.now < nextAttack || script) return;
      perform(n, c, pick(n));
      runDue(n, c);
    },
    modifyIncoming(n, hit, c) {
      if (hit.source.kind !== 'player') return hit.damage;
      if (punish > 0) {
        const d = punish;
        punish = 0;
        // He leaves the tick after the punish lands (A t630 -> 631, t2254 -> 2255; C 3 of 3).
        if (outAt > c.now + 1) outAt = c.now + 1;
        return Math.min(d, n.hp);
      }
      return Math.min(hit.damage, PLAYER_CAP.min + c.world.rng.int(PLAYER_CAP.max - PLAYER_CAP.min));
    },
    onDeath(n, c) {
      deathTick = c.now;
      stage = 'dead';
      bossQ = [];
      worldQ = [];
      afterQ = [];
      waves.length = 0;
      outAt = -1;
      // Killed in a strikes window: nothing he left on the roof outlives him.
      for (const o of [...portals, ...images]) if (c.world.npc(o.index) === o) c.despawnNpc(o);
      portals = [];
      images = [];
    },
  };

  ctx.setTarget(boss, PLAYER);
  ctx.face(boss, PLAYER);

  return {
    get boss() { return boss; },
    get phase() { return phase; },
    get stage() { return stage; },
    get struck() { return struckTick === ctx.now ? struck : []; },
    get script() { return script; },
    set script(s) { script = s; },
    controller: (n) => (n.spawn.npcId === NPC.drakan || n.spawn.npcId === NPC.dead ? controller : undefined),
    onTickStart(c) {
      startTile = c.world.player.tile;
      const due = worldQ.filter((e) => e.at <= c.now);
      worldQ = worldQ.filter((e) => e.at > c.now);
      for (const e of due) e.fn(c);
      waveHitsNow(c);
      poolHits(c);
      hazardTick(c);
    },
    onPacket(packet: InputPacket, c) {
      if (packet.kind !== 'walk' || stage === 'dead') return false;
      // One dodge a tick; any other click is an ordinary walk on the tick it comes (no buffering, DODGE).
      if (dodgedAt === c.now) return false;
      const to = { x: packet.x, y: packet.y, plane: c.world.player.tile.plane };
      return comboDodge(c, to) || lungeDodge(c, to) || waveDodge(c, to);
    },
    onPlayerAttack(target, c, _spell, launch) {
      if (!boss || target.index !== boss.index || !launch) return;
      if (launch.accuracy === 'miss') {
        const w = [SPOT.wingLeft, SPOT.wingRight, SPOT.wingBack][c.world.rng.int(2)]!;
        c.spotAnim({ kind: 'npc', index: target.index }, w, 0, FADE.miss);
        fadeBlink(boss, c, FADE.miss);
      }
    },
    onPlayerHit(damage, label, c, hit) {
      if (punishCombo && label === 'Drakan jab' && damage > 0 && c.now <= punishCombo.end) punishCombo.hit = true;
      // Wave, pool and lightning hits turn the overhead prayer off as they land; it can go back on next tick (C t1010).
      if (PRAYER_OFF_HITS.has(label)) {
        for (const p of PROTECT) if (c.world.player.prayers.has(p)) c.disablePrayer(p, c.now, 'Your overhead prayers have been disabled.');
      }
      // His hits heal him by half, the blood strike volley's excepted (A: hit6 splats beside the player's).
      if (boss && !boss.dead && damage > 0 && label !== 'Drakan blood strike' && hit && hit.source.kind === 'npc' && hit.source.index === boss.index) {
        c.heal(boss, Math.floor(damage * HEAL_SHARE), true);
      }
    },
    afterPlayer(c) {
      for (const t of blocked) c.setBlocked(t, false);
      blocked = [];
      if (stage === 'dead') return;
      waveHitsAfter(c);
      drawWaves(c);
      const due = afterQ.filter((e) => e.at <= c.now);
      afterQ = afterQ.filter((e) => e.at > c.now);
      for (const e of due) e.fn(c);
    },
    status: (c) => (c.world.player.dead ? 'lost' : ended ? 'won' : 'running'),
    practice(id, c) {
      if (!boss || stage !== 'fight') return;
      clock = null;
      if (id === 'waves' && phase === 1) {
        c.setNpcHp(boss, PHASE2_HP - 1);
        nextAttack = c.now;
      } else if (id === 'lunges' && phase <= 2) {
        phase = 2;
        c.setNpcHp(boss, PHASE3_HP - 1);
        bossQ = [];
        nextAttack = c.now;
      }
    },
    cameraTarget: () => ({ tile: DRAKAN_START, size: SIZE }),
  };
}
