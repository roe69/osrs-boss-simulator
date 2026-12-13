// Lowerniel Drakan (docs/bosses/drakan.md): phase 1 spear combos, wide stab and swipe; phase 2 blood waves from twelve
// portals, blood strikes and magic; phase 3 blood pools, lightning and afterimage lunges, then the last stand.
// The player's dodges are the game's exact moves: a click in a combo strafes a tile or rolls two, a click through a
// wave or a lunge rolls three (A t1196, t1302, t1625, t2066).

import type {
  ActorRef, EncounterContext, EncounterInstance, HitSpec, InputPacket, NpcController, NpcState, Prayer, Tile,
} from '../../shared';
import { Collision } from '../../shared';
import {
  ATTACK, BOLT_PROJ, BOLT_SPAWN, DESPAWN_AFTER_DEATH, DRAKAN_START, DUST_DELAY, FLOOD, HAZARD_AREA, HEAL_SHARE, HIT,
  JAB_TILES, LIGHTNING, LUNGE, NPC, PHASE2, PHASE2_HP, PHASE3_HP, PLAYER_CAP, PLAYER_START, POOL, PORTALS, PRAYER_OFF,
  PUNISH, SEQ, SIZE, SOUND, SPIN_CALL_FAST, SPIN_CALL_SLOW, SPIN_RING, SPOT, STAB_BACK, STAB_DELAY, STAB_FRONT, STRIKE,
  STRIKES_AFTER, SWIPE_DELAY, SWIPE_TILES, TEMPO, WAVE, WAVE_PROJ, WAVE_ROWS, WAVE_SETS, WAVES_FIRST, WAVES_LATER, drakanSpawn,
  local, tile, type Tempo,
} from './data';

const PLAYER: ActorRef = { kind: 'player', pid: 0 };
const PROTECT: readonly Prayer[] = ['protect_from_magic', 'protect_from_missiles', 'protect_from_melee'];
const key = (x: number, y: number): number => x * 65536 + y;

export type Move = 'L' | 'R' | 'S';
/** One attack; `facing` (JAU11 cardinal) and `at` (his SW tile) only from a replay script. */
export type Attack =
  | { readonly kind: 'melee' }
  | { readonly kind: 'magic' }
  | { readonly kind: 'combo'; readonly moves: readonly Move[]; readonly tempo: Tempo; readonly facing?: number; readonly follow?: boolean }
  | { readonly kind: 'stab' | 'swipe'; readonly facing?: number; readonly hand?: Move };
export type Stage = 'fight' | 'waves' | 'lunges' | 'final' | 'dead';

export interface DrakanInstance extends EncounterInstance {
  /** The boss npc while he is on the roof, else null. */
  readonly boss: NpcState | null;
  readonly phase: 1 | 2 | 3;
  readonly stage: Stage;
  /** Tiles struck this tick (jab, spin, stab, swipe, lunge), world tiles. */
  readonly struck: readonly Tile[];
  /** Replay hooks: attacks to start by tick (his own pick is skipped then), and his tile at their start. */
  script: Map<number, { readonly attack: Attack; readonly at?: Tile }> | null;
}

interface Wave { readonly side: 'N' | 'S' | 'E'; readonly start: number; band: Set<number> }
interface Pool { readonly tile: Tile; readonly until: number }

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

export function createFight(ctx: EncounterContext): DrakanInstance {
  const rng = ctx.world.rng;
  ctx.placePlayer(PLAYER_START);

  let boss: NpcState | null = ctx.spawnNpc(drakanSpawn());
  let phase: 1 | 2 | 3 = 1;
  let stage: Stage = 'fight';
  let hpKeep = boss.hp;
  let nextAttack = ctx.now + 2;
  let meleeLeft = 0;
  /** Boss events by tick (combo moves, strikes, phase changes), run in his npc tick. */
  let bossQ: { at: number; fn: (n: NpcState, c: EncounterContext) => void }[] = [];
  /** World events by tick (waves, lunges, hazards), run at the tick's start. */
  let worldQ: { at: number; fn: (c: EncounterContext) => void }[] = [];
  let struck: Tile[] = [];
  let struckTick = -1;
  const waves: Wave[] = [];
  let pools: Pool[] = [];
  const flood = new Set<number>();
  let portals: NpcState[] = [];
  let images: NpcState[] = [];
  let wavesDone = 0;
  let lungeSets = 0;
  let strikeSets = 0;
  let hazards = false;
  let deathTick = -1;
  /** Combo dodge window: walk clicks are taken as dodges through `until`; `pending` waits for the next strike tick. */
  let dodge: { until: number; strikes: Set<number>; range: number; cycles: number; axis: boolean } | null = null;
  let pending: Tile | null = null;
  let dodgedAt = -1;
  /** Where the player stood before a dodge run at this tick's start: he reads that tile, the game moves the player after him. */
  let dodgeFrom: Tile | null = null;
  const seen = (c: EncounterContext): Tile => (dodgedAt === c.now && dodgeFrom ? dodgeFrom : c.world.player.tile);
  let rolledAt = -1;
  /** The combo after blood strikes: its jabs, and whether any landed (a clean one arms the punish). */
  let punishCombo: { hit: boolean; end: number } | null = null;
  let punish = 0;
  let prayersOffUntil = -1;
  let script: Map<number, { readonly attack: Attack; readonly at?: Tile }> | null = null;

  const bossRef = (): ActorRef => ({ kind: 'npc', index: boss!.index });
  const atB = (at: number, fn: (n: NpcState, c: EncounterContext) => void) => bossQ.push({ at, fn });
  const atW = (at: number, fn: (c: EncounterContext) => void) => worldQ.push({ at, fn });

  const mark = (c: EncounterContext, tiles: readonly Tile[], delay: number) => {
    if (struckTick !== c.now) struck = [];
    struckTick = c.now;
    for (const t of tiles) {
      struck.push(t);
      c.mapAnim(t, SPOT.dust, 0, delay);
    }
  };

  /** A struck-tile hit, read on the player's tile after this tick's dodges (A t1196: the jab missed the strafe). */
  const tileHit = (c: EncounterContext, tiles: readonly Tile[], spec: Omit<HitSpec, 'source' | 'target' | 'prayerTick' | 'applyTick'>, later = 0) => {
    const set = new Set(tiles.map((t) => key(t.x, t.y)));
    const when = c.now + later;
    c.queueHitIf({ ...spec, source: bossRef(), target: PLAYER, prayerTick: when, applyTick: when }, () => {
      const p = c.world.player.tile;
      return !set.has(key(p.x, p.y));
    });
  };

  const offPrayers = (c: EncounterContext) => {
    prayersOffUntil = c.now + PRAYER_OFF;
    for (const p of PROTECT) {
      if (c.world.player.prayers.has(p)) c.disablePrayer(p, prayersOffUntil, 'Your overhead prayers have been disabled.');
    }
  };

  const envHit = (c: EncounterContext, label: string, r: { readonly min: number; readonly max: number }, at = c.now + 1) => {
    c.queueHit({
      source: { kind: 'npc', index: -1 }, target: PLAYER, style: 'typeless', maxHit: r.max, minHit: r.min, prayerTick: at, applyTick: at,
      accuracy: 'always', blockedByPrayer: false, capped: false, label,
    });
    atW(at, offPrayers);
  };

  // ---- dodges ----

  /** Move the player toward `to`: up to `range` tiles, straight line steps over walkable tiles. */
  const dodgeTo = (c: EncounterContext, to: Tile, range: number, cycles: number, axis: boolean) => {
    const p = c.world.player.tile;
    let dx = to.x - p.x, dy = to.y - p.y;
    if (axis) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
      dx = Math.sign(dx) * range;
      dy = Math.sign(dy) * range;
    }
    let cur = p;
    for (let i = 0; i < range && (cur.x !== p.x + dx || cur.y !== p.y + dy); i++) {
      const sx = Math.sign(p.x + dx - cur.x), sy = Math.sign(p.y + dy - cur.y);
      if (!c.world.collision.canStep({ x: cur.x, y: cur.y, plane: cur.plane, size: 1 }, sx, sy)) break;
      cur = { x: cur.x + sx, y: cur.y + sy, plane: cur.plane };
    }
    if (cur.x === p.x && cur.y === p.y) return;
    const dist = Math.max(Math.abs(cur.x - p.x), Math.abs(cur.y - p.y));
    const seq = dist === 1 ? SEQ.strafe : SEQ.roll;
    c.forceMovePlayer(cur, 0, dist === 1 ? 8 : cycles, { seq, lockUntil: c.now });
    dodgeFrom = p;
    dodgedAt = c.now;
    if (dist > 1) rolledAt = c.now;
  };

  const runPending = (c: EncounterContext) => {
    if (!dodge || !pending || dodgedAt === c.now || !dodge.strikes.has(c.now)) return;
    dodgeTo(c, pending, dodge.range, dodge.cycles, dodge.axis);
    pending = null;
  };

  // ---- combos ----

  /** Walk his SW tile `tiles` forward (stepToward stops once the target is under his own footprint). */
  const advance = (m: NpcState, c: EncounterContext, f: number, tiles: number) => {
    const [sx, sy] = step(f);
    let to = m.tile;
    for (let i = 0; i < tiles && c.world.collision.canStep({ ...to, size: SIZE }, sx, sy); i++) to = { ...to, x: to.x + sx, y: to.y + sy };
    if (to !== m.tile) c.moveNpc(m, to, tiles > 1 ? 'run' : 'walk');
    c.faceAngle(m, f, true);
  };

  const callSpot = (move: Move, fast: boolean, slow: boolean): number[] => {
    if (move === 'S') return [...(fast ? SPIN_CALL_FAST : SPIN_CALL_SLOW)];
    // A left-arm particle calls a right jab (A t1193).
    if (move === 'R') return [slow ? SPOT.callLeftSlow : SPOT.callLeft];
    return [slow ? SPOT.callRightSlow : SPOT.callRight];
  };

  /**
   * Each tick of a combo he turns to the player (cardinal) and closes in: steps forward with the player 2 rows ahead,
   * runs two with 3+ (A t1197, t1272, t1301, t1320, t1451, t1494), never on a spin or after a last spin (t1273, t1274).
   */
  const close = (m: NpcState, c: EncounterContext, f?: number): number => {
    const face = f ?? facingToward(m.tile, seen(c));
    const ahead = aheadOf(m.tile, face, seen(c));
    if (ahead >= 2) advance(m, c, face, Math.min(2, ahead - 1));
    else c.faceAngle(m, face, true);
    return face;
  };

  const startCombo = (n: NpcState, c: EncounterContext, a: Extract<Attack, { kind: 'combo' }>, f: number) => {
    const T = c.now;
    const tempo = TEMPO[a.tempo];
    const slowIds = phase === 1 && n.hp < 2900;
    // Calls: the last N slots of the tempo's call cycles.
    const calls = tempo.calls.slice(Math.max(0, tempo.calls.length - a.moves.length));
    const callAt = a.moves.length > calls.length ? [...Array(a.moves.length - calls.length).fill(0), ...calls] : calls;
    for (let i = 0; i < tempo.tellTicks; i++) {
      atB(T + i, (m, cc) => {
        close(m, cc, i === 0 ? f : undefined);
        cc.playSeq({ kind: 'npc', index: m.index }, SEQ.tell, tempo.tellDelay[i] ?? 0);
        a.moves.forEach((mv, j) => {
          const cyc = callAt[j]! - i * 30;
          if (cyc < 0 || cyc >= 30) return;
          for (const s of callSpot(mv, phase > 1, slowIds)) cc.spotAnim({ kind: 'npc', index: m.index }, s, 0, cyc);
        });
        if (i === 0) {
          cc.soundAt(m.tile, SOUND.call, 15, 0);
          cc.soundAt(m.tile, SOUND.call2, 15, 20);
          cc.soundAt(m.tile, SOUND.call, 15, 40);
          cc.soundAt(m.tile, SOUND.call3, 15, 60);
        }
        if (a.tempo === 'fast') {
          cc.spotAnim({ kind: 'npc', index: m.index }, SPOT.ready, 0, 30);
          cc.spotAnim({ kind: 'npc', index: m.index }, SPOT.glow, 0, 30);
        }
      });
    }
    const R = T + tempo.tellTicks;
    atB(R, (m, cc) => {
      close(m, cc);
      cc.playSeq({ kind: 'npc', index: m.index }, SEQ.ready);
      if (a.tempo !== 'fast') {
        cc.spotAnim({ kind: 'npc', index: m.index }, SPOT.ready, 0);
        cc.spotAnim({ kind: 'npc', index: m.index }, SPOT.glow, 0);
      }
    });
    const jabTicks = new Set<number>();
    a.moves.forEach((mv, j) => {
      const t = R + 1 + j;
      if (mv !== 'S') jabTicks.add(t);
      atB(t, (m, cc) => {
        const ref: ActorRef = { kind: 'npc', index: m.index };
        if (mv === 'S') {
          const face = facingToward(m.tile, seen(cc));
          cc.faceAngle(m, face, true);
          cc.playSeq(ref, SEQ.spin);
          cc.spotAnim(ref, SPOT.spin, 0);
          const ring = (SPIN_RING[face] ?? SPIN_RING[512]!).map(([dx, dy]) => ({ x: m.tile.x + dx, y: m.tile.y + dy, plane: m.tile.plane }));
          mark(cc, ring, DUST_DELAY.spin);
          tileHit(cc, ring, { style: 'melee', meleeType: 'slash', maxHit: HIT.spin.max, minHit: HIT.spin.min, accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Drakan spin' }, 1);
          return;
        }
        const face = close(m, cc);
        cc.playSeq(ref, mv === 'L' ? SEQ.jabLeft : SEQ.jabRight);
        cc.spotAnim(ref, mv === 'L' ? SPOT.jabLeft : SPOT.jabRight, 0);
        const tiles = jabTiles(m.tile, face, mv);
        mark(cc, tiles, DUST_DELAY.strike);
        tileHit(cc, tiles, {
          style: 'melee', meleeType: 'stab', maxHit: HIT.jab.max, minHit: HIT.jab.min, prayed: { minHit: HIT.jab.min, maxHit: HIT.jab.prayedMax },
          accuracy: 'always', blockedByPrayer: true, capped: true, label: 'Drakan jab',
        });
      });
    });
    const last = R + a.moves.length;
    // One more step after a last jab, then the chase (A t1199, t1208; none after a last spin, t1274).
    atB(last + 1, (m, cc) => {
      if (a.moves[a.moves.length - 1] !== 'S') close(m, cc);
      cc.face(m, PLAYER);
    });
    // Clicks from the ready glow on are dodges (W: "focus on the red visual highlight"; A t1240 -> 1241).
    dodge = { until: last, strikes: jabTicks, range: 2, cycles: 15, axis: false };
    pending = null;
    nextAttack = T + ATTACK.afterCombo + Math.max(0, a.moves.length - 3);
    return last;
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

  const melee = (n: NpcState, c: EncounterContext) => {
    // Out of reach on his turn he steps in and stabs on the same tick (A t1211, t1460, t1550).
    if (!c.world.inMeleeRange({ ...n.tile, size: SIZE }, { ...c.world.player.tile, size: 1 })) stepIn(n, c);
    c.face(n, PLAYER);
    c.playSeq({ kind: 'npc', index: n.index }, SEQ.melee);
    c.queueHit({
      source: { kind: 'npc', index: n.index }, target: PLAYER, style: 'melee', meleeType: 'stab', maxHit: HIT.melee.max,
      prayed: { minHit: 0, maxHit: HIT.melee.prayedMax }, prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true,
      capped: true, label: 'Drakan melee',
    });
    nextAttack = c.now + ATTACK.melee[phase - 1]!;
  };

  const magic = (n: NpcState, c: EncounterContext) => {
    const ref: ActorRef = { kind: 'npc', index: n.index };
    c.playSeq(ref, SEQ.magic);
    c.spotAnim(ref, BOLT_SPAWN[1]!, 0);
    c.projectile({ spotAnimId: BOLT_PROJ[1]!, source: ref, sourceTile: n.tile, target: PLAYER, startCycle: 30, endCycle: 90, startHeight: 90, endHeight: 40, slope: 16, progress: 0 });
    const land = c.now + 3; // A t1763 -> 1766
    c.queueHit({
      source: ref, target: PLAYER, style: 'magic', maxHit: HIT.magic.max, prayerTick: land, applyTick: land, accuracy: 'roll',
      blockedByPrayer: true, capped: true, label: 'Drakan blood bolt', onRoll: () => c.spotAnim(PLAYER, SPOT.boltImpact, 0),
    });
    nextAttack = c.now + ATTACK.melee[phase - 1]!;
  };

  /** Wide stab or swipe, then a one- or two-jab follow-up on the same hand (A t1362, t1979). */
  const aoe = (n: NpcState, c: EncounterContext, kind: 'stab' | 'swipe', f: number, given?: Move) => {
    const T = c.now;
    const ref = (m: NpcState): ActorRef => ({ kind: 'npc', index: m.index });
    c.faceAngle(n, f, true);
    c.playSeq(ref(n), kind === 'stab' ? SEQ.stabTell : SEQ.swipeTell);
    const hitAt = T + (kind === 'stab' ? STAB_DELAY : SWIPE_DELAY);
    // The swipe follows a player who stepped away in its last two ticks and turns to them (A t1490, t1520, t1580).
    const follow = (m: NpcState, cc: EncounterContext) => {
      const p = cc.world.player.tile;
      const under = p.x >= m.tile.x && p.x < m.tile.x + SIZE && p.y >= m.tile.y && p.y < m.tile.y + SIZE;
      if (kind === 'swipe' && !under && !cc.world.inMeleeRange({ ...m.tile, size: SIZE }, { ...cc.world.player.tile, size: 1 })) stepIn(m, cc);
    };
    atB(hitAt - 1, (m, cc) => {
      follow(m, cc);
      cc.spotAnim(ref(m), SPOT.glow, 0);
    });
    atB(hitAt, (m, cc) => {
      if (kind === 'stab') {
        // He steps a tile toward a player off his lanes (A t1361, t1977), then stabs along the tell's facing.
        const p = cc.world.player.tile;
        const lat = f === 512 || f === 1536 ? p.y - m.tile.y : p.x - m.tile.x;
        if (lat < 0 || lat > 1) {
          const d = Math.sign(lat), ew = f === 512 || f === 1536;
          if (cc.world.collision.canStep({ ...m.tile, size: SIZE }, ew ? 0 : d, ew ? d : 0)) {
            cc.moveNpc(m, ew ? { ...m.tile, y: m.tile.y + d } : { ...m.tile, x: m.tile.x + d }, 'walk');
            cc.faceAngle(m, f, true);
          }
        }
        cc.playSeq(ref(m), SEQ.stab);
        cc.spotAnim(ref(m), SPOT.stab, 0, 7);
        const front = STAB_FRONT.map(([a, l]) => frameTile(m.tile, f, a, l));
        const back = STAB_BACK.map(([a, l]) => frameTile(m.tile, f, a, l));
        mark(cc, front, DUST_DELAY.strike);
        mark(cc, back, DUST_DELAY.back);
        const spec = { style: 'melee' as const, meleeType: 'stab' as const, maxHit: HIT.stab.max, minHit: HIT.stab.min, accuracy: 'always' as const, blockedByPrayer: false, capped: true, label: 'Drakan wide stab' };
        tileHit(cc, front, spec);
        tileHit(cc, back, spec);
      } else {
        // Its tiles stay round the tell's front even when he turned to the player (A t1491: tell south, swipe faces west).
        follow(m, cc);
        cc.face(m, PLAYER);
        cc.playSeq(ref(m), SEQ.swipe);
        const tiles = SWIPE_TILES.map(([a, l]) => frameTile(m.tile, f, a, l));
        mark(cc, tiles, DUST_DELAY.strike);
        tileHit(cc, tiles, { style: 'melee', meleeType: 'slash', maxHit: HIT.swipe.max, minHit: HIT.swipe.min, accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Drakan swipe' });
      }
    });
    // The follow-up: one tell tick, then jabs of one hand (phase 2's later combos: two; A t1979..1982).
    atB(hitAt + 1, (m, cc) => {
      const hand: Move = given ?? (rng.int(1) === 0 ? 'L' : 'R');
      const f2 = facingToward(m.tile, cc.world.player.tile);
      startCombo(m, cc, { kind: 'combo', moves: phase === 2 ? [hand, hand] : [hand], tempo: 'follow', follow: true }, f2);
    });
    nextAttack = hitAt + 1 + ATTACK.afterCombo;
  };

  // ---- attack choice ----

  const jabs = (k: number): Move[] => Array.from({ length: k }, () => (rng.int(1) === 0 ? 'L' : 'R'));
  const withSpin = (moves: Move[]): Move[] => {
    const at = 1 + rng.int(Math.min(1, moves.length - 1));
    return [...moves.slice(0, at), 'S', ...moves.slice(at)];
  };

  /**
   * His pick (UNVERIFIED weights, the order fitted to A's final attempt and B's attempts): one or two melee swings
   * between specials; phase 1 above 2700 plain three-jab combos, below it spins, wide stabs and swipes; phase 2 opens
   * on blood bolts and quick two-jab combos, spins from 1500, stabs and swipes from 1250; phase 3 combos with spins.
   */
  const pick = (n: NpcState): Attack => {
    if (meleeLeft > 0) {
      meleeLeft--;
      return { kind: 'melee' };
    }
    meleeLeft = 1 + (rng.int(9) < 3 ? 1 : 0);
    const r = rng.int(99);
    const hp = n.hp;
    if (phase === 1) {
      if (hp > 2700) return r < 30 ? { kind: 'combo', moves: withSpin(jabs(2 + rng.int(1))), tempo: 'mid' } : { kind: 'combo', moves: jabs(3), tempo: rng.int(1) ? 'slow' : 'mid' };
      if (r < 30) return { kind: 'swipe' };
      if (r < 50) return { kind: 'stab' };
      if (r < 80) return { kind: 'combo', moves: withSpin(jabs(2 + rng.int(1))), tempo: 'mid' };
      return { kind: 'combo', moves: jabs(2), tempo: 'fast' };
    }
    if (stage === 'final') {
      if (r < 50) return { kind: 'combo', moves: withSpin(jabs(2 + rng.int(1))), tempo: 'mid' };
      if (r < 75) return { kind: 'combo', moves: jabs(3), tempo: 'mid' };
      return { kind: 'combo', moves: jabs(2), tempo: 'fast' };
    }
    if (hp > 1500) return r < 50 ? { kind: 'magic' } : { kind: 'combo', moves: jabs(2), tempo: 'fast' };
    if (hp > 1250) return r < 60 ? { kind: 'combo', moves: withSpin(jabs(2 + rng.int(1))), tempo: 'mid' } : { kind: 'combo', moves: jabs(3), tempo: 'mid' };
    if (r < 25) return { kind: 'stab' };
    if (r < 45) return { kind: 'swipe' };
    return r < 75 ? { kind: 'combo', moves: withSpin(jabs(2 + rng.int(1))), tempo: 'mid' } : { kind: 'combo', moves: jabs(3), tempo: 'mid' };
  };

  const perform = (n: NpcState, c: EncounterContext, a: Attack) => {
    const f = ('facing' in a && a.facing !== undefined) ? a.facing : facingToward(n.tile, c.world.player.tile);
    if (a.kind === 'melee') melee(n, c);
    else if (a.kind === 'magic') magic(n, c);
    else if (a.kind === 'combo') startCombo(n, c, a, f);
    else aoe(n, c, a.kind, f, a.hand);
  };

  // ---- leaving and returning ----

  const leave = (at: number) => {
    atB(at, (m, cc) => {
      cc.playSeq({ kind: 'npc', index: m.index }, SEQ.phaseOut);
      cc.spotAnim({ kind: 'npc', index: m.index }, SPOT.phaseOut, 0);
    });
    atB(at + 1, (m, cc) => {
      hpKeep = m.hp;
      cc.despawnNpc(m);
      boss = null;
      bossQ = [];
    });
  };

  const comeBack = (c: EncounterContext, at: Tile) => {
    boss = c.spawnNpc(drakanSpawn(at, hpKeep));
    c.playSeq(bossRef(), SEQ.phaseIn);
    c.spotAnim(bossRef(), SPOT.phaseIn, 0);
    c.setTarget(boss, PLAYER);
    c.face(boss, PLAYER);
  };

  /** A walkable roof spot 4-6 tiles from the player, for his return (A t1673: 5 away). */
  const nearTile = (c: EncounterContext): Tile => {
    const p = local(c.world.player.tile);
    const free = (x: number, y: number) => [0, 1].every((dx) => [0, 1].every((dy) => {
      const t = tile(x + dx, y + dy);
      return (c.world.collision.flags(t.x, t.y, t.plane) & Collision.BlockMovementFull) === 0;
    }));
    for (let i = 0; i < 60; i++) {
      const x = p[0] + rng.int(12) - 6, y = p[1] + rng.int(12) - 6;
      if (Math.max(Math.abs(x - p[0]), Math.abs(y - p[1])) >= 4 && x >= 0 && y >= 0 && x <= 15 && y <= 15 && free(x, y)) return tile(x, y);
    }
    return tile(Math.max(0, Math.min(15, p[0] + 5)), Math.max(0, Math.min(15, p[1])));
  };

  /** Blood strikes (A t1673..1678): back, sacrifice, six bolts, then a combo whose clean dodge arms the punish. */
  const strikes = (c: EncounterContext, then: (c: EncounterContext) => void) => {
    comeBack(c, nearTile(c));
    const cast = c.now + 1;
    atB(cast, (m, cc) => {
      const ref: ActorRef = { kind: 'npc', index: m.index };
      cc.playSeq(ref, SEQ.magic, 18);
      const [lo, hi] = strikeSets++ === 0 ? [STRIKE.sacrifice.firstMin, STRIKE.sacrifice.firstMax] : [STRIKE.sacrifice.min, STRIKE.sacrifice.max];
      for (let i = 0; i < STRIKE.sacrifice.hits; i++) cc.damageNpc(m, lo + rng.int(hi - lo), ref);
      STRIKE.boltDelays.forEach((d, i) => {
        cc.spotAnim(ref, BOLT_SPAWN[i]!, 0, d);
        cc.projectile({ spotAnimId: BOLT_PROJ[i]!, source: ref, sourceTile: m.tile, target: PLAYER, startCycle: 30 + d, endCycle: STRIKE.land * 30, startHeight: 90, endHeight: 40, slope: 16, progress: 0 });
        cc.soundAt(m.tile, SOUND.bolts, 10, 11 + d);
        const land = cc.now + STRIKE.land;
        cc.queueHit({
          source: ref, target: PLAYER, style: 'magic', maxHit: HIT.bolt.max, prayerTick: land, applyTick: land, accuracy: 'roll',
          blockedByPrayer: true, capped: true, label: 'Drakan blood strike', onRoll: i === 0 ? () => cc.spotAnim(PLAYER, SPOT.boltImpact, 0) : undefined,
        });
      });
      cc.face(m, PLAYER);
    });
    const tell = cast + STRIKE.comboAfter;
    atB(tell, (m, cc) => {
      const last = startCombo(m, cc, { kind: 'combo', moves: jabs(3), tempo: 'slow' }, facingToward(m.tile, cc.world.player.tile));
      punishCombo = { hit: false, end: last };
      leave(tell + STRIKE.leaveAfter);
      atW(tell + STRIKE.leaveAfter + 2, then);
    });
    nextAttack = tell;
  };

  // ---- phase 2: waves ----

  const startPhase2 = (n: NpcState, c: EncounterContext) => {
    phase = 2;
    stage = 'waves';
    const t0 = c.now;
    bossQ = [];
    dodge = null;
    c.playSeq({ kind: 'npc', index: n.index }, SEQ.obliterate, 32);
    atW(t0 + PHASE2.portals, (cc) => {
      portals = (['N', 'S', 'E'] as const).flatMap((side) => PORTALS[side].map(([x, y]) => {
        const p = cc.spawnNpc({
          npcId: NPC.portal, name: 'Portal', combatLevel: 0, tile: tile(x, y), size: 2, standSeq: SEQ.portalStand, walkSeq: SEQ.portalStand,
          orientation: side === 'N' ? 0 : side === 'S' ? 1024 : 512, combat: { hitpoints: 50, attack: 1, strength: 1, defence: 0, ranged: 1, magic: 1, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 4 },
          attackable: false, blocksNpcs: false,
        });
        cc.playSeq({ kind: 'npc', index: p.index }, SEQ.portalSpawn);
        return p;
      }));
    });
    atW(t0 + PHASE2.flood, (cc) => {
      for (const [y, x0, x1] of FLOOD) {
        for (let x = x0; x <= x1; x++) {
          flood.add(key(x, y));
          cc.mapAnim(tile(x, y), SPOT.poolSpawn, 0, POOL.spawnDelay);
          cc.mapAnim(tile(x, y), SPOT.poolIdle, 0, POOL.spawnDelay + 30, 30 * 600);
        }
      }
    });
    leave(t0 + PHASE2.out);
    waveSet(t0 + PHASE2.firstWave);
  };

  const waveSet = (start: number) => {
    const list = wavesDone === 0 ? WAVES_FIRST : WAVES_LATER;
    for (const [off, side] of list) atW(start + off, (c) => chargeWave(c, side));
    atW(start + (wavesDone === 0 ? STRIKES_AFTER.first : STRIKES_AFTER.later), (c) => {
      wavesDone++;
      strikes(c, (cc) => {
        const clean = punishCombo && !punishCombo.hit;
        if (clean) punish = PUNISH[2 - 1]!;
        if (wavesDone >= WAVE_SETS || clean) endWaves(cc);
        else waveSet(cc.now + PHASE2.nextSet);
      });
    });
  };

  const chargeWave = (c: EncounterContext, side: 'N' | 'S' | 'E') => {
    for (const [x, y] of PORTALS[side]) {
      for (let i = 0; i < 4; i++) {
        const to = side === 'N' ? tile(x + i - 1, 17) : side === 'S' ? tile(x + i - 1, -1) : tile(17, y + i - 1);
        c.projectileToTile({ spotAnimId: WAVE_PROJ.charge, source: { kind: 'npc', index: -1 }, sourceTile: tile(x + 1, y + 1), targetTile: to, startCycle: 0, endCycle: 90, startHeight: 155, endHeight: 0, slope: 16, progress: 0 });
      }
    }
    waves.push({ side, start: c.now + WAVE.appear, band: new Set() });
  };

  /** Each tick a wave runs 3 tiles; the tiles it crossed this tick are its band (A t1624). */
  const stepWaves = (c: EncounterContext) => {
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i]!;
      const k = c.now - w.start;
      w.band = new Set();
      if (k < 0) continue;
      if (k >= WAVE.steps) {
        waves.splice(i, 1);
        continue;
      }
      const rows = WAVE_ROWS[w.side];
      const to = rows[k]!;
      const dir = w.side === 'N' || w.side === 'E' ? -1 : 1;
      const from = to - dir * WAVE.stride;
      const [lo, hi] = w.side === 'E' ? WAVE.spanE : WAVE.span;
      for (let lane = lo; lane <= hi; lane++) {
        for (let r = from + dir; dir > 0 ? r <= to : r >= to; r += dir) w.band.add(w.side === 'E' ? key(r, lane) : key(lane, r));
        const a = w.side === 'E' ? tile(from, lane) : tile(lane, from);
        const b = w.side === 'E' ? tile(to, lane) : tile(lane, to);
        c.projectileToTile({ spotAnimId: k === 0 ? WAVE_PROJ.spawn : WAVE_PROJ.move, source: { kind: 'npc', index: -1 }, sourceTile: a, targetTile: b, startCycle: 0, endCycle: 30, startHeight: 0, endHeight: 0, slope: 0, progress: 0 });
      }
    }
  };

  /** A wave hits a player who ends the tick in its band or walked across it; a roll through it is safe (W, A t1669). */
  const waveHits = (c: EncounterContext) => {
    if (rolledAt === c.now) return;
    const p = c.world.player.tile, q = c.world.player.prevTile;
    for (const w of waves) {
      if (w.band.size === 0) continue;
      const lp = local(p), lq = local(q);
      const inside = w.band.has(key(lp[0], lp[1]));
      let crossed = false;
      if (!inside && (lp[0] !== lq[0] || lp[1] !== lq[1])) {
        const steps = Math.max(Math.abs(lp[0] - lq[0]), Math.abs(lp[1] - lq[1]));
        for (let s = 1; s < steps && !crossed; s++) {
          const x = Math.round(lq[0] + ((lp[0] - lq[0]) * s) / steps), y = Math.round(lq[1] + ((lp[1] - lq[1]) * s) / steps);
          crossed = w.band.has(key(x, y));
        }
      }
      if (inside || crossed) {
        envHit(c, 'Blood wave', HIT.wave);
        return;
      }
    }
  };

  /** True when a wave's next step crosses the player's tile: a click then rolls (A t1630 vs t1645). */
  const waveThreat = (c: EncounterContext): boolean => {
    const lp = local(c.world.player.tile);
    return waves.some((w) => {
      const k = c.now + 1 - w.start;
      if (k < 0 || k >= WAVE.steps) return false;
      const rows = WAVE_ROWS[w.side];
      const dir = w.side === 'N' || w.side === 'E' ? -1 : 1;
      const to = rows[k]!, from = to - dir * WAVE.stride;
      const r = w.side === 'E' ? lp[0] : lp[1];
      const lane = w.side === 'E' ? lp[1] : lp[0];
      const [lo, hi] = w.side === 'E' ? WAVE.spanE : WAVE.span;
      return lane >= lo && lane <= hi && Math.abs(r - (from + to) / 2) <= WAVE.stride + 1;
    });
  };

  const endWaves = (c: EncounterContext) => {
    for (const k of flood) {
      const x = Math.floor(k / 65536), y = k % 65536;
      c.stopSpotAnim(tile(x, y), SPOT.poolIdle);
      c.mapAnim(tile(x, y), SPOT.poolDespawn, 0);
    }
    flood.clear();
    waves.length = 0;
    for (const p of portals) c.playSeq({ kind: 'npc', index: p.index }, SEQ.portalDespawn);
    atW(c.now + 1, (cc) => {
      for (const p of portals) cc.despawnNpc(p);
      portals = [];
    });
    atW(c.now + 2, (cc) => {
      comeBack(cc, tile(16, 9)); // A t1745: back on the east side
      stage = 'fight';
      meleeLeft = 1;
      nextAttack = cc.now + 5;
    });
  };

  // ---- phase 3: lunges ----

  const startPhase3 = (n: NpcState, c: EncounterContext) => {
    phase = 3;
    stage = 'lunges';
    bossQ = [];
    dodge = null;
    hpKeep = n.hp;
    c.playSeq({ kind: 'npc', index: n.index }, SEQ.phaseOut);
    c.spotAnim({ kind: 'npc', index: n.index }, SPOT.phaseOut, 0);
    const gone = c.now + 1;
    atW(gone, (cc) => {
      if (boss) {
        hpKeep = boss.hp;
        cc.despawnNpc(boss);
        boss = null;
      }
      hazards = true;
    });
    lungeSet(gone + LUNGE.first);
  };

  const lungeSet = (first: number) => {
    let t = first;
    for (let i = 0; i < LUNGE.perSet; i++) {
      atW(t, lunge);
      if (i < LUNGE.perSet - 1) t += LUNGE.gapMin + rng.int(LUNGE.gapMax - LUNGE.gapMin);
    }
    atW(t + LUNGE.strikesAfter, (c) => {
      lungeSets++;
      strikes(c, (cc) => {
        if (punishCombo && !punishCombo.hit) punish = PUNISH[3 - 1]!;
        if (lungeSets < LUNGE.sets) lungeSet(cc.now + LUNGE.first - 1);
        else {
          stage = 'final';
          comeBack(cc, tile(16, 9)); // A t2258
          nextAttack = cc.now + 5;
          meleeLeft = 0;
        }
      });
    });
  };

  const DIRS: readonly [number, number][] = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];

  /** One lunge: three images sweep 90 degrees round the player, the strike comes from the last (A t2064..2066). */
  const lunge = (c: EncounterContext) => {
    const p = c.world.player.tile;
    const startDir = 2 * rng.int(3);
    const turn = rng.int(1) === 0 ? 1 : -1;
    const dirs = [0, 1, 2].map((i) => DIRS[(startDir + turn * i + 8) % 8]!);
    const spawnImage = (cc: EncounterContext, t: Tile): NpcState => {
      const n = cc.spawnNpc({
        npcId: NPC.afterimage, name: 'Lowerniel Drakan', combatLevel: 1, tile: t, size: 1, standSeq: -1, walkSeq: -1, orientation: 0,
        combat: { hitpoints: 1, attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 4 },
        attackable: false, blocksNpcs: false,
      });
      cc.faceTile(n, p, true);
      images.push(n);
      return n;
    };
    const wings = rng.int(1) === 0 ? SPOT.wingLeft : SPOT.wingRight;
    const shown = dirs.map(([dx, dy], i) => {
      const t = { x: p.x + dx * LUNGE.imageRange, y: p.y + dy * LUNGE.imageRange, plane: p.plane };
      const n = spawnImage(c, t);
      c.spotAnim({ kind: 'npc', index: n.index }, i < 2 ? wings : SPOT.wingBack, 0, LUNGE.imageDelays[i]!);
      c.mapAnim(t, SPOT.dust, 0, LUNGE.imageDelays[i]! + 5);
      return n;
    });
    const [fx, fy] = dirs[2]!;
    const from = { x: p.x + fx * LUNGE.strikeRange, y: p.y + fy * LUNGE.strikeRange, plane: p.plane };
    atW(c.now + 1, (cc) => {
      cc.despawnNpc(shown[0]!);
      const strikeImg = spawnImage(cc, from);
      atW(cc.now + 1, (c2) => {
        const ref: ActorRef = { kind: 'npc', index: strikeImg.index };
        c2.spotAnim(ref, SPOT.lunge, 0);
        const tiles: Tile[] = [];
        for (let k = 0; k < LUNGE.length; k++) {
          for (let w = -1; w <= 1; w++) tiles.push({ x: from.x - fx * k + (fy !== 0 ? w : 0), y: from.y - fy * k + (fx !== 0 ? w : 0), plane: from.plane });
        }
        mark(c2, tiles, DUST_DELAY.strike);
        const set = new Set(tiles.map((t) => key(t.x, t.y)));
        c2.queueHitIf({
          source: { kind: 'npc', index: -1 }, target: PLAYER, style: 'melee', meleeType: 'stab', maxHit: HIT.lunge.max, minHit: HIT.lunge.min,
          prayerTick: c2.now, applyTick: c2.now, accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Drakan lunge',
        }, () => !set.has(key(c2.world.player.tile.x, c2.world.player.tile.y)));
        for (const s of shown.slice(1)) c2.despawnNpc(s);
        atW(c2.now + 3, (c3) => c3.despawnNpc(strikeImg));
      });
    });
    // Clicks on the image ticks roll (W: "click 2-5 tiles away"; A t2066: up to 3 tiles, 25 cycles).
    dodge = { until: c.now + LUNGE.strike, strikes: new Set([c.now + LUNGE.strike]), range: 3, cycles: 25, axis: false };
    pending = null;
  };

  // ---- phase 3 hazards ----

  const inArea = (x: number, y: number) => x >= HAZARD_AREA.x0 && x <= HAZARD_AREA.x1 && y >= HAZARD_AREA.y0 && y <= HAZARD_AREA.y1;

  const hazardTick = (c: EncounterContext) => {
    if (!hazards) return;
    for (let i = 0; i < LIGHTNING.perTick; i++) {
      const x = HAZARD_AREA.x0 + rng.int(HAZARD_AREA.x1 - HAZARD_AREA.x0), y = HAZARD_AREA.y0 + rng.int(HAZARD_AREA.y1 - HAZARD_AREA.y0);
      const t = tile(x, y), d = rng.int(4);
      c.mapAnim(t, SPOT.shadow, 0, d);
      c.mapAnim(t, SPOT.lightning, 0, d + LIGHTNING.land * 30);
      c.soundAt(t, rng.int(1) ? SOUND.strikeA : SOUND.strikeB, 10, d + LIGHTNING.land * 30);
      const land = c.now + LIGHTNING.land;
      atW(land, (cc) => {
        cc.queueHitIf({
          source: { kind: 'npc', index: -1 }, target: PLAYER, style: 'typeless', maxHit: HIT.lightning.max, minHit: HIT.lightning.min,
          prayerTick: land, applyTick: land, accuracy: 'always', blockedByPrayer: false, capped: false, label: 'Lightning',
        }, () => {
          const p = cc.world.player.tile;
          const hit = p.x === t.x && p.y === t.y;
          if (hit) atW(land + 1, offPrayers);
          return !hit;
        });
      });
    }
    if (c.now % POOL.every === 0) {
      const x = HAZARD_AREA.x0 + rng.int(HAZARD_AREA.x1 - HAZARD_AREA.x0), y = HAZARD_AREA.y0 + rng.int(HAZARD_AREA.y1 - HAZARD_AREA.y0);
      if (inArea(x, y) && !pools.some((p) => p.tile.x === tile(x, y).x && p.tile.y === tile(x, y).y)) {
        const t = tile(x, y);
        c.mapAnim(t, SPOT.poolSpawn, 0, POOL.spawnDelay);
        c.mapAnim(t, SPOT.poolIdle, 0, POOL.spawnDelay + 30, POOL.lasts * 30);
        c.soundAt(t, SOUND.poolA, 5, 66);
        c.soundAt(t, SOUND.poolB, 5, 66);
        pools.push({ tile: t, until: c.now + POOL.lasts });
      }
    }
    pools = pools.filter((p) => {
      if (p.until > c.now) return true;
      c.stopSpotAnim(p.tile, SPOT.poolIdle);
      c.mapAnim(p.tile, SPOT.poolDespawn, 0);
      return false;
    });
  };

  const poolHits = (c: EncounterContext) => {
    const p = c.world.player.tile;
    const [lx, ly] = local(p);
    const onPool = flood.has(key(lx, ly)) || pools.some((q) => q.tile.x === p.x && q.tile.y === p.y && q.until - POOL.lasts < c.now);
    if (onPool) envHit(c, 'Blood pool', HIT.pool);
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
        if (c.now === deathTick + DESPAWN_AFTER_DEATH) c.despawnNpc(n);
        return;
      }
      runDue(n, c);
      if (boss !== n) return;
      if (phase === 2 && stage === 'fight' && n.hp < PHASE3_HP) {
        startPhase3(n, c);
        return;
      }
      if (stage !== 'fight' && stage !== 'final') return;
      if (bossQ.length > 0 || (dodge && c.now <= dodge.until)) return;
      const p = c.world.player;
      if (p.dead) return;
      const scripted = script?.get(c.now);
      if (scripted) {
        if (scripted.at) c.moveNpc(n, scripted.at, 'teleport');
        perform(n, c, scripted.attack);
        runDue(n, c);
        return;
      }
      if (phase === 1 && n.hp < PHASE2_HP && c.now >= nextAttack) {
        startPhase2(n, c);
        return;
      }
      const me = { ...n.tile, size: SIZE };
      const reach = c.world.inMeleeRange(me, { ...p.tile, size: 1 });
      if (!reach) {
        if (script) return;
        // A melee turn one step out steps in and stabs (melee()); otherwise he runs at the player (A t1223, t1275).
        if (!(c.now >= nextAttack && meleeLeft > 0 && c.world.distance(me, { ...p.tile, size: 1 }) <= 2)) {
          c.face(n, PLAYER);
          c.stepToward(n, p.tile);
          c.stepToward(n, p.tile);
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
        return Math.min(d, n.hp);
      }
      return Math.min(hit.damage, PLAYER_CAP.min + c.world.rng.int(PLAYER_CAP.max - PLAYER_CAP.min));
    },
    onDeath(n, c) {
      deathTick = c.now;
      stage = 'dead';
      hazards = false;
      bossQ = [];
      worldQ = [];
      waves.length = 0;
      dodge = null;
      // Killed in a strikes window: nothing he left on the roof outlives him.
      for (const o of [...portals, ...images]) if (c.world.npc(o.index) === o) c.despawnNpc(o);
      portals = [];
      images = [];
      c.playSeq({ kind: 'npc', index: n.index }, SEQ.death);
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
    controller: (n) => (n.spawn.npcId === NPC.drakan ? controller : undefined),
    onTickStart(c) {
      const due = worldQ.filter((e) => e.at <= c.now);
      worldQ = worldQ.filter((e) => e.at > c.now);
      for (const e of due) e.fn(c);
      if (dodge && c.now > dodge.until) {
        dodge = null;
        pending = null;
      }
      runPending(c);
      stepWaves(c);
      hazardTick(c);
    },
    onPacket(packet: InputPacket, c) {
      if (packet.kind !== 'walk' || stage === 'dead') return false;
      const to = { x: packet.x, y: packet.y, plane: c.world.player.tile.plane };
      if (stage === 'waves' && waveThreat(c) && dodgedAt !== c.now) {
        dodgeTo(c, to, WAVE.stride, 25, true);
        return true;
      }
      if (!dodge || c.now > dodge.until) return false;
      // A click before his glow walks as usual (W: clicking before it leads to taking hits).
      const firstStrike = Math.min(...dodge.strikes, dodge.until);
      if (c.now < firstStrike - 1) return false;
      pending = to;
      runPending(c);
      return true;
    },
    onPlayerAttack(target, c, _spell, launch) {
      if (!boss || target.index !== boss.index || !launch) return;
      if (launch.accuracy === 'miss') {
        const w = [SPOT.wingLeft, SPOT.wingRight, SPOT.wingBack][c.world.rng.int(2)]!;
        c.spotAnim({ kind: 'npc', index: target.index }, w, 0, 15);
      }
    },
    onPlayerHit(damage, label, c, hit) {
      if (punishCombo && label === 'Drakan jab' && damage > 0 && c.now <= punishCombo.end) punishCombo.hit = true;
      // Every hit of his heals him by half (A: hit6 splats beside the player's).
      if (boss && !boss.dead && damage > 0 && hit && hit.source.kind === 'npc' && hit.source.index === boss.index) {
        c.heal(boss, Math.floor(damage * HEAL_SHARE), true);
      }
    },
    afterPlayer(c) {
      if (stage === 'dead') return;
      waveHits(c);
      poolHits(c);
    },
    status: (c) => (c.world.player.dead ? 'lost' : deathTick >= 0 ? 'won' : 'running'),
    practice(id, c) {
      if (!boss || stage !== 'fight') return;
      if (id === 'waves' && phase === 1) {
        c.setNpcHp(boss, PHASE2_HP - 1);
        nextAttack = c.now;
      } else if (id === 'lunges' && phase <= 2) {
        if (phase === 1) {
          phase = 2;
          wavesDone = WAVE_SETS;
        }
        c.setNpcHp(boss, PHASE3_HP - 1);
      }
    },
    cameraTarget: () => ({ tile: DRAKAN_START, size: SIZE }),
  };
}

