import type { EncounterContext, EncounterOptions, NpcState, PlayerAppearance, Tile } from '../../shared';
import { BOMB, CHAMBER, COMBAT, FALLING, FIRE_WALL, RAIN, RISES, SLOT, cheb, inChamber, tileAt } from './data';
import type { Facing, Side } from './data';
import type { OlmState } from './fight';

export const TRIO_ROLES = ['Head Runner', 'Mage', 'Melee'] as const;
export type TrioRole = typeof TRIO_ROLES[number];
type Flank = Exclude<Facing, 'F'>;
type Style = 'melee' | 'magic' | 'ranged';
type Weapon = Style | 'warhammer';

export const roleFor = (options: EncounterOptions): TrioRole | undefined => TRIO_ROLES.find((role) => role === options.role);
export const otherFlank = (side: Flank): Flank => side === 'L' ? 'R' : 'L';
export const northFlank = (wall: Side): Flank => wall === 'W' ? 'L' : 'R';
export const flankFor = (role: Exclude<TrioRole, 'Head Runner'>): Flank => role === 'Melee' ? 'L' : 'R';
export const runnerFacing = (s: OlmState, set: Flank): Facing =>
  s.stage === 'fight' && s.trioSet === set ? s.facing : 'F';
const middleY = 5740;
export const DRAGON_WARHAMMER = 13576;
const WARHAMMER_GFX = 1292;

/** The melee thumb and the two sides of the three-tile running lane. Wall swaps mirror the lanes. */
export function roleTile(wall: Side, role: TrioRole, set: Flank, facing: Facing = 'F'): Tile {
  const edge = wall === 'W' ? CHAMBER.minX : CHAMBER.maxX;
  const inward = wall === 'W' ? 1 : -1;
  const flank = role === 'Head Runner' ? (facing === 'F' ? set : otherFlank(facing)) : flankFor(role);
  const sign = flank === northFlank(wall) ? 1 : -1;
  if (role === 'Melee') return tileAt(edge, middleY + sign * 3);
  if (role === 'Mage' && set === 'L') return tileAt(edge, middleY + sign * 6);
  return tileAt(edge + inward * (role === 'Mage' ? 3 : 4), middleY + sign);
}

const meleeCastingTile = (wall: Side): Tile => tileAt(
  wall === 'W' ? CHAMBER.minX : CHAMBER.maxX, middleY + (wall === 'W' ? 6 : -6),
);

export const acrossTile = (home: Tile, wall: Side, from: Flank): Tile =>
  tileAt(home.x, middleY + (from === northFlank(wall) ? -1 : 1));

/** Tank the auto on the middle tile when it can be a flame wall. */
export function mageTankTile(s: OlmState, now: number, home: Tile): Tile | undefined {
  const slot = Math.floor((now - s.firstAction) / SLOT);
  if (s.facing === 'R' && s.stage === 'fight' && (s.power === 'flame' || s.power === null)
    && slot > 0 && slot % 2 === 1 && (s.specialWaiting || s.nextSpecialSlot === slot + 2)) {
    return tileAt(home.x, middleY);
  }
}

const gear = {
  magic: {
    worn: { weapon: 22323, head: 21018, body: 21021, legs: 21024, amulet: 12002, hands: 19544 },
    stand: 813, walk: 1205, run: 1210, seq: 1167, projectile: 1539, speed: 4, maxHit: 40, color: 7,
  },
  melee: {
    worn: { weapon: 22325, head: 26382, body: 26384, legs: 26386 },
    stand: 8057, walk: 819, run: 824, seq: 8056, projectile: null, speed: 5, maxHit: 60, color: 2,
  },
  warhammer: {
    worn: { weapon: DRAGON_WARHAMMER, head: 26382, body: 26384, legs: 26386 },
    stand: 808, walk: 819, run: 824, seq: 1378, projectile: null, speed: 6, maxHit: 55, color: 2,
  },
  ranged: {
    worn: { weapon: 20997, head: 27235, body: 27238, legs: 27241, ammo: 11212 },
    stand: 808, walk: 819, run: 824, seq: 426, projectile: 1120, speed: 5, maxHit: 52, color: 15,
  },
} as const;
const kits = [0, 10, -1, -1, 33, -1, 42];
export const TRIO_ASSETS = {
  kits: kits.filter((id) => id >= 0),
  objs: Object.values(gear).flatMap(({ worn }) => Object.values(worn)),
  seqs: Object.values(gear).flatMap(({ stand, walk, run, seq }) => [stand, walk, run, seq]),
  spotAnims: [WARHAMMER_GFX, ...Object.values(gear).flatMap(({ projectile }) => projectile === null ? [] : [projectile])],
};

export const FINISH_TOGETHER_HP = 75;

const appearance = (style: Weapon): PlayerAppearance => {
  const { worn, stand, walk, run, color } = gear[style];
  return {
    female: false, kits, worn, colors: [color, color, 0, 0, 0], standSeq: stand, walkSeq: walk, runSeq: run,
  };
};

export interface Teammate {
  readonly role: TrioRole;
  readonly npc: NpcState;
  style: Weapon;
  openedRise: number;
  attackAt: number;
  boundUntil: number;
  supplyAt: number;
  brewDoses: number;
}

export function spawnTeam(c: EncounterContext, playerRole: TrioRole, side: Side, set: Flank, rise: number): Teammate[] {
  return TRIO_ROLES.filter((role) => role !== playerRole).map((role) => {
    const meleeCaster = role === 'Melee' && rise < RISES - 1;
    const style = role === 'Melee' && !meleeCaster ? 'melee' : 'magic';
    const look = appearance(style);
    const npc = c.spawnNpc({
      npcId: -1, appearance: look, name: `AI ${role}`, combatLevel: 0,
      tile: meleeCaster && set === 'R' ? meleeCastingTile(side) : roleTile(side, role, set),
      size: 1, orientation: side === 'W' ? 512 : 1536, standSeq: look.standSeq, walkSeq: look.walkSeq,
      combat: { ...COMBAT.left, hitpoints: 99 }, attackable: false, blocksNpcs: false, freezable: false,
    });
    return { role, npc, style, openedRise: -1, attackAt: 0, boundUntil: -1, supplyAt: 0, brewDoses: 8 * 4 };
  });
}

const up = (npc: NpcState | null): npc is NpcState => npc !== null && !npc.dead;

const attackTarget = (s: OlmState, mate: Teammate): NpcState | null => {
  if (s.stage === 'final') return s.head;
  if (s.stage !== 'fight') return null;
  const { left, right } = s;
  if (s.rise < RISES - 1) return up(right) ? right : left;
  if (!up(left) || s.clench || s.heal) return right;
  if (!up(right)) return left;
  if (left.hp <= FINISH_TOGETHER_HP && right.hp > FINISH_TOGETHER_HP) return right;
  if (right.hp <= FINISH_TOGETHER_HP && left.hp > FINISH_TOGETHER_HP) return left;
  return mate.role === 'Melee' ? left : right;
};

function hostileTile(s: OlmState, tile: Tile, now: number): boolean {
  return s.pools.has(`${tile.x},${tile.y}`)
    || s.bursts.some((b) => b.large <= now + 1 && cheb(b.tile, tile) === 0)
    || s.rain.some((r) => r.at <= now + 1 && cheb(r.tile, tile) <= 1)
    || s.falling.some((r) => r.at <= now + 1 && cheb(r.tile, tile) === 0)
    || s.bombs.some((b) => b.at <= now + 1 && cheb(b.tile, tile) <= 3)
    || s.bolts.some((b) => b.tiles.slice(Math.max(0, now - b.start + b.first - 1), now - b.start + b.first + 2).some((t) => cheb(t, tile) === 0));
}

const directions = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

function step(c: EncounterContext, n: NpcState, goal: Tile, s: OlmState): boolean {
  const dx = Math.sign(goal.x - n.tile.x), dy = Math.sign(goal.y - n.tile.y);
  const prefer = [[dx, dy], [dx, 0], [0, dy]] as const;
  const moves = hostileTile(s, n.tile, c.now) ? [...prefer, ...directions] : prefer;
  for (const [x, y] of moves) {
    const dest = tileAt(n.tile.x + x, n.tile.y + y);
    if ((x || y) && inChamber(dest) && !hostileTile(s, dest, c.now) && c.world.collision.canStep({ ...n.tile, size: 1 }, x, y)) {
      c.moveNpc(n, dest, 'run');
      return true;
    }
  }
  return false;
}

/** A two-tile run can escape a hazard by crossing the first unsafe tile. */
function runAroundHazards(c: EncounterContext, s: OlmState, n: NpcState, goal: Tile): void {
  const score = (tile: Tile): number => {
    let risk = s.pools.has(`${tile.x},${tile.y}`) ? 20 : 0;
    for (const rain of s.rain) {
      const d = cheb(rain.tile, tile);
      if (d <= 1) risk += d === 0 ? RAIN.direct[1] : RAIN.splash[1];
    }
    for (const f of s.falling) if (cheb(f.tile, tile) === 0) risk += FALLING.max;
    for (const bomb of s.bombs) {
      const d = cheb(bomb.tile, tile);
      if (bomb.at <= c.now + 4 && d <= BOMB.radius) risk += BOMB.perRing * (BOMB.radius + 1 - d);
    }
    if (s.fireTrap && s.fireTrap.until >= c.now && Math.abs(s.fireTrap.row - tile.y) <= 1) risk += FIRE_WALL.scorchMax;
    return risk * 10 + cheb(tile, goal) * 2 + Math.abs(tile.x - goal.x) + Math.abs(tile.y - goal.y);
  };
  const reachable = (from: Tile, dx: number, dy: number): Tile | undefined => {
    const next = tileAt(from.x + dx, from.y + dy);
    return inChamber(next) && c.world.collision.canStep({ ...from, size: 1 }, dx, dy) ? next : undefined;
  };
  let best = score(n.tile);
  let path: Tile[] = [];
  const consider = (end: Tile, via?: Tile): void => {
    const cost = score(end);
    if (cost >= best) return;
    best = cost;
    path = via ? [via, end] : [end];
  };
  for (const [dx, dy] of directions) {
    const first = reachable(n.tile, dx, dy);
    if (!first) continue;
    consider(first);
    for (const [x, y] of directions) {
      const last = reachable(first, x, y);
      if (last) consider(last, first);
    }
  }
  for (const tile of path) c.moveNpc(n, tile, 'run');
}

export function teamTurn(c: EncounterContext, s: OlmState, mate: Teammate, skippingFlank: Flank): void {
  const n = mate.npc;
  if (n.dead || s.stage === 'dead' || s.stage === 'waiting') return;
  if (n.hp <= 55 && mate.brewDoses > 0 && c.now >= mate.supplyAt) {
    c.heal(n, 16, true);
    mate.supplyAt = c.now + 3;
    mate.brewDoses--;
  }
  const wall = s.stage === 'fallen' ? (s.side === 'W' ? 'E' : 'W') : s.side;
  let goal = roleTile(wall, mate.role, skippingFlank, runnerFacing(s, skippingFlank));
  const meleeCaster = mate.role === 'Melee' && (s.stage === 'fallen' ? s.rise + 1 < RISES - 1 : s.rise < RISES - 1 && !s.rightDead);
  if (meleeCaster && skippingFlank === 'R') goal = meleeCastingTile(wall);
  const opening = mate.role === 'Melee' && s.stage === 'fight' && up(s.left) && mate.openedRise !== s.rise;
  const target = opening ? s.left : attackTarget(s, mate);
  // The runner keeps turning the head even while helping with the melee hand.
  const keepLane = mate.role === 'Head Runner' || (mate.role === 'Mage' && (skippingFlank === 'L' || s.rise < RISES - 1));
  const style: Style = s.stage === 'final' ? 'ranged' : target && target === s.left && !keepLane ? 'melee' : 'magic';
  if (opening) {
    goal = meleeThumb(wall);
  } else if (s.stage === 'final') {
    const sign = mate.role === 'Head Runner' ? 0 : flankFor(mate.role) === northFlank(wall) ? 1 : -1;
    goal = tileAt(goal.x, middleY + sign * 6);
  } else if (s.trioSkip !== 'F' && mate.role !== 'Head Runner' && flankFor(mate.role) === s.trioSkip) {
    goal = acrossTile(goal, wall, s.trioSkip);
  } else if (mate.role === 'Mage' && skippingFlank === 'R') {
    goal = mageTankTile(s, c.now, goal) ?? (style === 'melee' ? roleTile(wall, 'Melee', skippingFlank) : goal);
  }
  if (s.teamSwap?.pair.includes(n)) goal = s.teamSwap.meet;
  if (s.siphon) goal = s.siphon.tiles.reduce((a, b) => cheb(n.tile, a) <= cheb(n.tile, b) ? a : b);

  c.face(n, null);
  if (c.now > mate.boundUntil) {
    if (s.stage === 'final' || s.fireTrap) runAroundHazards(c, s, n, goal);
    else if (step(c, n, goal, s)) step(c, n, goal, s);
  }
  if (!up(target) || c.now < mate.attackAt || s.teamSwap?.pair.includes(n)) return;
  if (style === 'melee' ? !c.world.inMeleeRange({ ...n.tile, size: 1 }, { ...target.tile, size: target.spawn.size })
    : c.world.distance({ ...n.tile, size: 1 }, { ...target.tile, size: target.spawn.size }) > 10) return;

  const weapon = opening ? 'warhammer' : style;
  if (weapon !== mate.style) {
    const look = appearance(weapon);
    c.transformNpc(n, { appearance: look, standSeq: look.standSeq, walkSeq: look.walkSeq });
    mate.style = weapon;
  }
  const { speed, maxHit, projectile, seq } = gear[weapon];
  mate.attackAt = c.now + speed;
  const source = { kind: 'npc', index: n.index } as const;
  const defender = { kind: 'npc', index: target.index } as const;
  c.face(n, defender);
  c.playSeq(source, seq);
  if (opening) {
    mate.openedRise = s.rise;
    c.spotAnim(source, WARHAMMER_GFX, 0);
  }
  if (projectile !== null) c.projectile({
    spotAnimId: projectile, source, sourceTile: n.tile, target: defender,
    startCycle: 0, endCycle: 48, startHeight: 96, endHeight: 96, slope: 8, progress: 0,
  });
  // A melee hit's miss chance scales with the target's Defence roll.
  const missChance = style === 'melee' ? 0.15 * (target.defence + 9) / (target.spawn.combat.defence + 9) : 0.15;
  const damage = c.world.rng.next() < 1 - missChance ? c.world.rng.int(maxHit) : 0;
  c.queueHit({
    source, target: defender, style, maxHit: damage, minHit: damage, prayerTick: c.now,
    applyTick: c.now + (projectile === null ? 1 : 2), accuracy: 'always', blockedByPrayer: false, capped: false,
    ...(opening ? { drainDefence: 0.3, label: 'AI Melee warhammer' } : { label: n.spawn.name }),
  });
}

export function meleeThumb(side: Side): Tile {
  return roleTile(side, 'Melee', 'L');
}
