// K'ril Tsutsaroth on the real engine over the room's floor (docs/bosses/kril.md): each number of data.ts pinned (the
// recorded ones from replays/community/bosses/gwd/OSRS-Kreearra-801-rev234-GridMaster.bin), the prayer smash, a full
// kill with each preset and a death with Invincible off.

import { describe, expect, it } from 'vitest';
import {
  CYCLES_PER_TICK, Collision, type CombatEvent, type Encounter, type EncounterContext, type InputPacket, type Loadout, type Tile, type TickReport,
  type WorldSnapshot as Snapshot,
} from '../../shared';
import { createCollisionMap, createEngine, createItemTables } from '../../engine';
import { NO_ASSETS } from '../../engine/state';
import { loadout } from '../../engine/enginetest';
import {
  ATTACK_SPEED, DEMONBANE, FLIGHT, GUARD_DEATH_DELAY, GUARD_DESPAWN, KRIL_MAGIC_LAND, POISON_START, GUARD_SEQ, GUARD_SPAWN_DELAY, KRIL_DESPAWN, KRIL_SEQ, MAX_HIT, MIN_HIT, NPC, PLANE, ROOM, SOUND, SPAWN,
  SMASH_MESSAGE, SPECTRAL, SPOT, STARTS, flightEnd, landTicks, retaliationDelay,
} from './data';
import { createFight, type KrilInstance } from './fight';
import { krilEncounter } from '.';

/** The room's floor (map dump of region 11603 plane 2); everything else blocked. */
function room() {
  const m = createCollisionMap(2880, 5312, 64, 64);
  for (let y = 5312; y < 5376; y++) {
    for (let x = 2880; x < 2944; x++) {
      if (!(x >= ROOM.x0 && x <= ROOM.x1 && y >= ROOM.y0 && y <= ROOM.y1)) m.add(x, y, PLANE, Collision.Object);
    }
  }
  return m;
}

function start(options: Record<string, boolean | string> = {}, seed = 1, lo: Loadout = loadout()) {
  let inst!: KrilInstance;
  let ctx!: EncounterContext;
  const enc: Encounter = { ...krilEncounter, create: (c) => ((ctx = c), (inst = createFight(c))) };
  const engine = createEngine();
  engine.start({ encounter: enc, options: { invincible: true, ...options }, loadout: lo, collision: room(), items: createItemTables(), assets: NO_ASSETS, seed });
  const p = engine.world.player as unknown as { prayerPoints: number; skills: { hitpoints: { current: number } } };
  const heal = () => {
    p.skills.hitpoints.current = 99;
    p.prayerPoints = 99;
  };
  return { engine, inst: () => inst, ctx: () => ctx, s: () => inst.state, heal };
}
type Run = ReturnType<typeof start>;

function runN(r: Run, n: number, each?: (tick: number) => InputPacket[], heal = true, snaps?: Snapshot[]): TickReport[] {
  const out: TickReport[] = [];
  for (let i = 0; i < n; i++) {
    if (heal) r.heal();
    out.push(r.engine.runTick(each?.(r.engine.world.tick + 1) ?? []));
    snaps?.push(r.engine.snapshot());
    if (out.at(-1)!.status !== 'running') break;
  }
  return out;
}
const hitsBy = (rs: readonly TickReport[], label: string) =>
  rs.flatMap((x) => x.events).filter((e): e is Extract<CombatEvent, { kind: 'hit' }> => e.kind === 'hit' && e.target.kind === 'player' && e.label === label);
const T = (x: number, y: number): Tile => ({ x, y, plane: PLANE });
const PRAY_MELEE = { quickPrayersOn: true };
const meleePrayer = loadout({ quickPrayers: ['protect_from_melee'] });
const magePrayer = loadout({ quickPrayers: ['protect_from_magic'] });
/** Sounds started on the snapshot's tick. */
const soundsNow = (snap: Snapshot, id: number) => snap.sounds.filter((x) => x.soundId === id && x.startCycle >= snap.tick * CYCLES_PER_TICK);
const newProj = (snap: Snapshot, id: number) => snap.projectiles.filter((x) => x.spotAnimId === id && x.startCycle >= snap.tick * CYCLES_PER_TICK);
/** Spotanims put on an actor on tick t (new since the tick before), as [id, height, delay]; snaps[i] = tick i + 1. */
function gfxOn(snaps: readonly Snapshot[], t: number, pick: (a: Snapshot['actors'][number]) => boolean): number[][] {
  const of = (s: Snapshot | undefined) => s?.actors.find(pick)?.spotAnims ?? [];
  const before = new Set(of(snaps[t - 2]).map((g) => `${g.spotAnimId}:${g.startCycle}`));
  return of(snaps[t - 1]).filter((g) => !before.has(`${g.spotAnimId}:${g.startCycle}`)).map((g) => [g.spotAnimId, g.height, g.startCycle - t * CYCLES_PER_TICK]);
}
const isPlayer = (a: Snapshot['actors'][number]) => a.kind === 'player';
const synths = (snap: Snapshot) => snap.sounds.filter((x) => !x.tile && x.startCycle >= snap.tick * CYCLES_PER_TICK).map((x) => x.soundId);

describe("K'ril: spawn [REC 64 of 64]", () => {
  it("the player inside the north door, K'ril 5x5 with 255 hp; the bodyguards appear 5 ticks later", () => {
    const r = start();
    const boss = r.s().boss!;
    expect(r.engine.world.player.tile).toEqual(STARTS.Door);
    expect(boss.tile).toEqual(SPAWN.kril);
    expect([boss.spawn.size, boss.maxHp, boss.spawn.npcId]).toEqual([5, 255, NPC.kril]);
    expect(r.engine.world.npcs.map((n) => n.spawn.npcId)).toEqual([NPC.kril]);
    runN(r, GUARD_SPAWN_DELAY - 1);
    expect(r.s().minions).toEqual([]);
    runN(r, 1);
    expect(r.engine.world.npcs.map((n) => n.spawn.npcId).sort()).toEqual([NPC.kril, NPC.tstanon, NPC.zakln, NPC.balfrug]);
    expect(r.s().minions.map((m) => [m.spawn.size, m.maxHp])).toEqual([[3, 142], [2, 150], [3, 161]]);
    expect(r.s().minions.map((m) => m.tile)).toEqual([SPAWN.tstanon, SPAWN.zakln, SPAWN.balfrug]);
    expect([SPAWN.kril, SPAWN.tstanon, SPAWN.zakln, SPAWN.balfrug]).toEqual([T(2925, 5322), T(2932, 5328), T(2919, 5327), T(2921, 5319)]);
    for (const n of r.engine.world.npcs) {
      const s = n.spawn.size;
      expect(n.tile.x >= ROOM.x0 && n.tile.x + s - 1 <= ROOM.x1 && n.tile.y >= ROOM.y0 && n.tile.y + s - 1 <= ROOM.y1).toBe(true);
    }
  });

  it('the corner start moves the player; bodyguards can be turned off', () => {
    expect(start({ start: 'South-east corner' }).engine.world.player.tile).toEqual(STARTS['South-east corner']);
    const r = start({ bodyguards: false });
    runN(r, GUARD_SPAWN_DELAY + 2);
    expect(r.engine.world.npcs.map((n) => n.spawn.npcId)).toEqual([NPC.kril]);
  });
});

describe("K'ril: attacks", () => {
  it('attacks every 6 ticks from melee range: 1/3 magic 10..30, the rest melee up to 46', () => {
    const r = start({ bodyguards: false });
    const rs = runN(r, 600);
    const atks = r.s().attacks;
    expect(atks.length).toBeGreaterThan(80);
    for (let i = 1; i < atks.length; i++) expect(atks[i]!.tick - atks[i - 1]!.tick).toBe(ATTACK_SPEED.kril);
    const magic = atks.filter((a) => a.kind === 'magic').length / atks.length;
    expect(magic).toBeGreaterThan(0.2);
    expect(magic).toBeLessThan(0.47);
    const melee = hitsBy(rs, "K'ril melee").map((h) => h.damage);
    const mage = hitsBy(rs, "K'ril magic").map((h) => h.damage).filter((d) => d > 0);
    expect(Math.max(...melee)).toBeLessThanOrEqual(MAX_HIT.melee);
    expect(Math.max(...mage)).toBeLessThanOrEqual(MAX_HIT.magic);
    expect(Math.min(...mage)).toBeGreaterThanOrEqual(MIN_HIT.magic);
  });

  it('the step that brings him into reach swings on the same tick [REC 64 of 64]', () => {
    const r = start({ bodyguards: false });
    const boss = r.s().boss!;
    let arrived = -1;
    for (let i = 0; i < 20 && r.s().attacks.length === 0; i++) {
      runN(r, 1);
      if (arrived < 0 && r.engine.world.inMeleeRange({ ...boss.tile, size: 5 }, { ...r.engine.world.player.tile, size: 1 })) arrived = r.engine.world.tick;
    }
    expect(arrived).toBeGreaterThan(0);
    expect(r.s().attacks[0]!.tick).toBe(arrived);
    expect(r.s().boss!.tile).toEqual(T(2925, 5326));
  });

  it('a player who steps into reach after his turn is swung at on the next tick, also when hit then (no flinch)', () => {
    const r = start({ bodyguards: false });
    const boss = r.s().boss!;
    // Recorded kill t4568: he stops at y 5324 while the player steps from 5331 to 5329 the same tick.
    runN(r, 2);
    expect(boss.tile).toEqual(T(2925, 5324));
    r.ctx().placePlayer(T(2925, 5329));
    r.ctx().damageNpc(boss, 5, { kind: 'player', pid: 0 });
    runN(r, 1);
    expect(r.s().attacks[0]!.tick).toBe(r.engine.world.tick);
  });

  it('melee lands on the attack tick with synth 3866 [REC 45 of 45]; magic 2 ticks later [REC2 24 of 25]', () => {
    const r = start({ bodyguards: false });
    const snaps: Snapshot[] = [];
    const rs = runN(r, 200, undefined, true, snaps);
    for (const a of r.s().attacks) {
      const label = a.kind === 'magic' ? "K'ril magic" : "K'ril melee";
      expect(a.land - a.tick).toBe(a.kind === 'magic' ? KRIL_MAGIC_LAND : 0);
      expect(hitsBy([rs[a.land - 1]!], label).length).toBe(1);
      if (a.kind === 'melee') expect(synths(snaps[a.tick - 1]!)).toContain(SOUND.krilMelee);
    }
    expect([KRIL_SEQ.attack, KRIL_SEQ.magic, flightEnd(FLIGHT.kril, 1), KRIL_MAGIC_LAND]).toEqual([6948, 6950, 56, 2]);
  });

  it('a landed cast puts 157 (height 124) and 3875 at the flight end, sent on the cast tick [REC2 22 of 22]', () => {
    const r = start({ bodyguards: false }, 2);
    const snaps: Snapshot[] = [];
    const rs = runN(r, 400, undefined, true, snaps);
    const landed = r.s().attacks.filter((a) => a.kind === 'magic' && hitsBy([rs[a.land - 1]!], "K'ril magic").some((h) => h.damage > 0));
    expect(landed.length).toBeGreaterThan(2);
    for (const a of landed) {
      const snap = snaps[a.tick - 1]!;
      expect(gfxOn(snaps, a.tick, isPlayer).filter(([id]) => id === SPOT.impact || id === SPOT.splash)).toEqual([[SPOT.impact, 124, 56]]);
      expect(soundsNow(snap, SOUND.impact).map((x) => x.startCycle - snap.tick * CYCLES_PER_TICK)).toEqual([56]);
    }
  });

  it('magic: 1224 at height 30 on him, area sound 3861 at delay 30, projectile 1225 launch 50 end 56 [REC 20 of 20]', () => {
    const r = start({ bodyguards: false });
    const snaps: Snapshot[] = [];
    runN(r, 300, undefined, true, snaps);
    const casts = r.s().attacks.filter((a) => a.kind === 'magic');
    expect(casts.length).toBeGreaterThan(3);
    for (const a of casts) {
      const snap = snaps[a.tick - 1]!;
      expect(gfxOn(snaps, a.tick, (x) => x.kind === 'npc' && x.npcId === NPC.kril)).toEqual([[SPOT.magicCast, 30, 0]]);
      const c0 = snap.tick * CYCLES_PER_TICK;
      expect(soundsNow(snap, SOUND.cast).map((x) => [x.tile, x.startCycle - c0])).toEqual([[r.s().boss!.tile, 30]]);
      const p = newProj(snap, SPOT.magicProj);
      expect(p.map((x) => [x.startCycle - c0, x.endCycle - c0, x.startHeight, x.endHeight, x.slope, x.progress])).toEqual([[50, 56, 0, 0, 16, 155]]);
    }
  });

  it('under Protect from Magic the cast splashes: 85 (height 124) and 227 at the flight end, no damage [REC 20 of 20]', () => {
    const r = start({ bodyguards: false, quickPrayersOn: true }, 2, magePrayer);
    const snaps: Snapshot[] = [];
    const rs = runN(r, 300, undefined, true, snaps);
    const casts = r.s().attacks.filter((a) => a.kind === 'magic');
    expect(casts.length).toBeGreaterThan(3);
    for (const a of casts) {
      expect(gfxOn(snaps, a.tick, isPlayer).filter(([id]) => id === SPOT.splash)).toEqual([[SPOT.splash, 124, 56]]);
      expect(soundsNow(snaps[a.tick - 1]!, SOUND.splash).map((x) => x.startCycle - snaps[a.tick - 1]!.tick * CYCLES_PER_TICK)).toEqual([56]);
      expect(hitsBy([rs[a.land - 1]!], "K'ril magic").every((h) => h.damage === 0)).toBe(true);
    }
  });

  it('never attacks with the player under him, and walks to a player out of reach', () => {
    const r = start({ bodyguards: false });
    r.ctx().placePlayer(T(SPAWN.kril.x + 2, SPAWN.kril.y + 2));
    r.s().redX = true;
    runN(r, 30);
    expect(r.s().attacks).toEqual([]);
    const far = start({ bodyguards: false, start: 'South-east corner' });
    const before = far.s().boss!.tile;
    runN(far, 3);
    expect(far.s().boss!.tile).not.toEqual(before);
  });

  it('a hit while out of combat (standing, not chasing) delays his next attack by half his speed (flinching)', () => {
    expect(retaliationDelay(6)).toBe(3);
    const r = start({ bodyguards: false });
    const boss = r.s().boss!;
    r.ctx().placePlayer(T(SPAWN.kril.x + 2, SPAWN.kril.y + 2));
    r.s().redX = true;
    runN(r, 20);
    r.ctx().placePlayer(T(SPAWN.kril.x + 2, SPAWN.kril.y + 5));
    const t0 = r.engine.world.tick;
    r.ctx().damageNpc(boss, 5, { kind: 'player', pid: 0 });
    expect(r.s().nextAttack).toBeGreaterThanOrEqual(t0 + 3);
  });

  it('a hit on him sends his hurt synth 404 [REC 291 of 291]', () => {
    const r = start({ bodyguards: false });
    const inst = r.inst();
    const base = inst.onTickStart?.bind(inst);
    inst.onTickStart = (c) => { base?.(c); r.ctx().damageNpc(r.s().boss!, 1, { kind: 'player', pid: 0 }); };
    runN(r, 1);
    expect(synths(r.engine.snapshot())).toContain(SOUND.krilHurt);
  });
});

describe("K'ril: prayer smash (wiki K'ril_Tsutsaroth/Strategies \"Prayer Smash\")", () => {
  it('only against Protect from Melee: about 1 in 9 of his melee attacks, 35..49 through the prayer, YARRRRRRR!', () => {
    const r = start({ bodyguards: false, ...PRAY_MELEE }, 3, meleePrayer);
    const rs = runN(r, 3000);
    const atks = r.s().attacks;
    const smashes = atks.filter((a) => a.kind === 'smash').length;
    const meleeish = atks.filter((a) => a.kind !== 'magic').length;
    expect(smashes / meleeish).toBeGreaterThan(0.06);
    expect(smashes / meleeish).toBeLessThan(0.18);
    const dmg = hitsBy(rs, "K'ril prayer smash").map((h) => h.damage);
    expect(dmg.length).toBe(smashes);
    expect(Math.min(...dmg)).toBeGreaterThanOrEqual(MIN_HIT.smash);
    expect(Math.max(...dmg)).toBeLessThanOrEqual(MAX_HIT.smash);
    expect(hitsBy(rs, "K'ril melee").every((h) => h.damage === 0)).toBe(true);
    const plain = start({ bodyguards: false }, 3);
    runN(plain, 3000);
    expect(plain.s().attacks.some((a) => a.kind === 'smash')).toBe(false);
  });

  it('drains half the current prayer points, rounded down; a Spectral spirit shield a quarter', () => {
    for (const [lo, want] of [[meleePrayer, 49], [loadout({ quickPrayers: ['protect_from_melee'], equipment: { shield: { id: SPECTRAL, qty: 1 } } }), 24]] as const) {
      const r = start({ bodyguards: false, ...PRAY_MELEE }, 5, lo);
      r.s().forceSmash = true;
      for (let i = 0; i < 30 && r.s().attacks.length === 0; i++) runN(r, 1);
      expect(r.s().attacks[0]!.kind).toBe('smash');
      expect(r.s().drains).toEqual([want]);
      expect(r.engine.snapshot().chat.map((x) => x.text)).toContain(SMASH_MESSAGE);
    }
  });
});

describe("K'ril: melee poison (wiki infobox \"Poisonous: Yes (16)\", Strategies \"Attack Styles\")", () => {
  it('an accurate swing poisons from 16, also through Protect from Melee', () => {
    expect(POISON_START).toBe(16);
    for (const [opts, lo] of [[{}, loadout()], [PRAY_MELEE, meleePrayer]] as const) {
      const r = start({ bodyguards: false, ...opts }, 4, lo);
      const rs = runN(r, 300);
      expect(r.s().poisons.length).toBeGreaterThan(0);
      const t = r.s().poisons[0]!;
      const a = r.s().attacks.find((x) => x.tick === t)!;
      expect(a.kind).toBe('melee');
      if (lo === meleePrayer) expect(hitsBy(rs, "K'ril melee").every((h) => h.damage === 0)).toBe(true);
      expect(r.engine.world.player.effects?.poison).toBeDefined();
      // Not on every swing: misses roll too.
      expect(r.s().poisons.length).toBeLessThan(r.s().attacks.filter((x) => x.kind === 'melee').length);
    }
  });

  it('magic and the prayer smash do not poison', () => {
    const r = start({ bodyguards: false, ...PRAY_MELEE }, 3, meleePrayer);
    runN(r, 1500);
    const kinds = new Set(r.s().poisons.map((t) => r.s().attacks.find((a) => a.tick === t)!.kind));
    expect([...kinds]).toEqual(['melee']);
  });
});

describe('demonbane (wiki Emberlight, Scorching_bow): all four are demons', () => {
  it('Emberlight 70%, scorching bow 30% accuracy; an accurate hit rolls up to floor(max x 1.7)', () => {
    expect(DEMONBANE).toEqual({ 29589: 0.7, 29591: 0.3 });
    const r = start({ bodyguards: false });
    const c = r.inst().controller(r.s().boss!)!;
    const boss = r.s().boss!;
    const atk = { style: 'melee' as const, weapon: 29589, category: 'slash_sword', special: false };
    expect(c.modifyPlayerAttack!(boss, atk, r.ctx())).toEqual({ accuracy: 1.7 });
    const hit = { source: { kind: 'player' as const, pid: 0 }, style: 'melee' as const, damage: 10, maxHit: 40, accuracy: 'hit' as const };
    const rolls = Array.from({ length: 400 }, () => c.modifyIncoming!(boss, hit, r.ctx()));
    expect(Math.max(...rolls)).toBeLessThanOrEqual(68);
    expect(Math.max(...rolls)).toBeGreaterThan(40);
    expect(c.modifyIncoming!(boss, { ...hit, accuracy: 'miss', damage: 0 }, r.ctx())).toBe(0);
    // Another weapon clears it.
    expect(c.modifyPlayerAttack!(boss, { ...atk, weapon: 4151 }, r.ctx())).toBeNull();
    expect(c.modifyIncoming!(boss, hit, r.ctx())).toBe(10);
  });
});

describe("K'ril: bodyguards [REC]", () => {
  it("Zakl'n and Balfrug attack on their first tick, then every 5 ticks; Tstanon swings on the tick he arrives", () => {
    const r = start();
    runN(r, 150);
    const first = (who: string) => r.s().attacks.find((a) => a.who === who)!.tick;
    expect(first('zakln')).toBe(GUARD_SPAWN_DELAY + 1);
    expect(first('balfrug')).toBe(GUARD_SPAWN_DELAY + 1);
    for (const who of ['tstanon', 'zakln', 'balfrug'] as const) {
      const ticks = r.s().attacks.filter((a) => a.who === who).map((a) => a.tick);
      expect(ticks.length).toBeGreaterThan(5);
      for (let i = 1; i < ticks.length; i++) expect(ticks[i]! - ticks[i - 1]!).toBe(ATTACK_SPEED.guard);
    }
    expect(r.s().attacks.find((a) => a.who === 'zakln')!.kind).toBe('ranged');
    expect(r.s().attacks.find((a) => a.who === 'balfrug')!.kind).toBe('magic');
    expect([GUARD_SEQ.tstanon, GUARD_SEQ.zakln, GUARD_SEQ.balfrug]).toEqual([64, 7077, 4630]);
  });

  it('Tstanon: the swing on the arrival tick with synth 397', () => {
    const r = start();
    const snaps: Snapshot[] = [];
    runN(r, 40, undefined, true, snaps);
    const t = r.s().minions[0]!;
    const a = r.s().attacks.find((x) => x.who === 'tstanon')!;
    const before = snaps[a.tick - 2]!.actors.find((x) => x.kind === 'npc' && x.npcId === NPC.tstanon)!;
    const at = snaps[a.tick - 1]!.actors.find((x) => x.kind === 'npc' && x.npcId === NPC.tstanon)!;
    expect(at.tile).not.toEqual(before.tile);
    expect(synths(snaps[a.tick - 1]!)).toContain(SOUND.tstanon);
    expect(t.spawn.npcId).toBe(NPC.tstanon);
  });

  it("flights: Zakl'n 1223 end 51 + 5d heights 120 / 146, Balfrug 1227 end 46 + 10d heights 90 / 124 with 1226 at 30", () => {
    const r = start();
    const snaps: Snapshot[] = [];
    const rs = runN(r, 150, undefined, true, snaps);
    for (const a of r.s().attacks.filter((x) => x.who === 'zakln' || x.who === 'balfrug')) {
      const snap = snaps[a.tick - 1]!;
      const c0 = snap.tick * CYCLES_PER_TICK;
      const zak = a.who === 'zakln';
      const f = zak ? FLIGHT.zakln : FLIGHT.balfrug;
      const p = newProj(snap, zak ? SPOT.zaklnProj : SPOT.balfrugProj);
      expect(p).toHaveLength(1);
      const d = (p[0]!.endCycle - c0 - f.base) / f.perTile;
      expect(Number.isInteger(d) && d >= 1).toBe(true);
      expect([p[0]!.startCycle - c0, p[0]!.startHeight, p[0]!.endHeight, p[0]!.slope, p[0]!.progress]).toEqual(zak ? [30, 120, 146, 15, 11] : [30, 90, 124, 16, 64]);
      expect(gfxOn(snaps, a.tick, (x) => x.kind === 'npc' && x.npcId === (zak ? NPC.zakln : NPC.balfrug))).toEqual([[zak ? SPOT.zaklnCast : SPOT.balfrugCast, zak ? 0 : 30, 0]]);
      // Zakl'n's hit on the tick the flight ends (76 -> +2); Balfrug's on his attack tick [W].
      expect(a.land - a.tick).toBe(zak ? landTicks(flightEnd(f, d)) : 0);
      expect(hitsBy([rs[a.land - 1]!], zak ? "Zakl'n ranged" : 'Balfrug magic').length).toBeGreaterThan(0);
    }
    expect([flightEnd(FLIGHT.zakln, 5), landTicks(76), flightEnd(FLIGHT.balfrug, 8)]).toEqual([76, 2, 126]);
  });

  it('max hits 15 / 21 / 16', () => {
    const r = start();
    const rs = runN(r, 600);
    const max = (l: string) => Math.max(...hitsBy(rs, l).map((h) => h.damage));
    expect(max('Tstanon melee')).toBeLessThanOrEqual(MAX_HIT.tstanon);
    expect(max("Zakl'n ranged")).toBeLessThanOrEqual(MAX_HIT.zakln);
    expect(max('Balfrug magic')).toBeLessThanOrEqual(MAX_HIT.balfrug);
    expect(max("Zakl'n ranged")).toBeGreaterThan(MAX_HIT.balfrug);
  });

  it('a dead bodyguard plays its death seq the next tick (Tstanon 68, the others 67) and is gone 5 ticks after it [REC2]', () => {
    for (const [i, seq] of [[0, 68], [1, 67], [2, 67]] as const) {
      const r = start();
      runN(r, GUARD_SPAWN_DELAY + 1);
      const m = r.s().minions[i]!;
      const t0 = r.engine.world.tick;
      r.ctx().damageNpc(m, 999, { kind: 'player', pid: 0 });
      const snaps: Snapshot[] = [];
      runN(r, GUARD_DEATH_DELAY + GUARD_DESPAWN - 1, undefined, true, snaps);
      const seqOn = (s: Snapshot) => s.actors.find((a) => a.kind === 'npc' && a.key === `n${m.index}`)?.actionSeq;
      expect(seqOn(snaps[0]!)).toMatchObject({ seqId: seq });
      expect(seqOn(snaps[0]!)!.startCycle).toBe((t0 + 1) * CYCLES_PER_TICK);
      expect(r.engine.world.npcs.some((n) => n.index === m.index)).toBe(true);
      runN(r, 1);
      expect(r.engine.world.npcs.some((n) => n.index === m.index)).toBe(false);
      expect(r.s().deaths.get(m.index)).toBe(t0);
    }
    expect([GUARD_SEQ.tstanonDeath, GUARD_SEQ.death, GUARD_DEATH_DELAY, GUARD_DESPAWN]).toEqual([68, 67, 1, 5]);
  });
});

describe("K'ril: death", () => {
  it('plays 6949, is removed 5 ticks later and the run is won with bodyguards alive [REC 64 of 64]', () => {
    const r = start();
    const boss = r.s().boss!;
    runN(r, GUARD_SPAWN_DELAY + 1);
    r.ctx().damageNpc(boss, 999, { kind: 'player', pid: 0 });
    const rs = runN(r, KRIL_DESPAWN + 2);
    const died = r.s().deaths.get(boss.index)!;
    expect(died).toBeGreaterThan(0);
    expect([KRIL_SEQ.death, KRIL_DESPAWN]).toEqual([6949, 5]);
    expect(rs.find((x) => x.tick < died + KRIL_DESPAWN)?.status).toBe('running');
    expect(rs.find((x) => x.tick === died + KRIL_DESPAWN)!.status).toBe('won');
    expect(r.s().minions.some((m) => !m.dead)).toBe(true);
  });

  it('the death synth 3864 is on the death tick', () => {
    const r = start({ bodyguards: false });
    runN(r, 2);
    const inst = r.inst();
    const base = inst.onTickStart?.bind(inst);
    inst.onTickStart = (c) => { base?.(c); r.ctx().damageNpc(r.s().boss!, 999, { kind: 'player', pid: 0 }); };
    runN(r, 1);
    expect(synths(r.engine.snapshot())).toContain(SOUND.krilDeath);
  });

  it('with Invincible off and no prayers the player dies and the run is lost', () => {
    const r = start({ invincible: false, quickPrayersOn: false });
    const rs = runN(r, 1500, undefined, false);
    expect(rs.at(-1)!.status).toBe('lost');
    expect(r.engine.world.player.dead).toBe(true);
  });
});

describe("K'ril: a full kill with each preset", () => {
  for (const preset of krilEncounter.info.presets) {
    it(`${preset.name}: the player attacks until he dies and the run is won`, () => {
      expect(preset.inventory.length).toBe(28);
      // Unit tests carry only the hand item rows; the cache rows of the other weapons are checked with SIM_NET (items.test.ts).
      const w = preset.equipment.weapon!.id;
      const covered = createItemTables().combat(w) !== undefined;
      const sub = w === 27275 ? 22323 : 4151;
      const r = start({}, 7, covered ? preset : { ...preset, equipment: { ...preset.equipment, weapon: { id: sub, qty: 1 } } });
      const boss = r.s().boss!;
      let pt = 0;
      const rs = runN(r, 800, () => [{ t: pt++, frameId: 0, kind: 'opnpc', index: boss.index, op: 2 }]);
      expect(r.s().deaths.has(boss.index)).toBe(true);
      expect(rs.at(-1)!.status).toBe('won');
    });
  }
});

describe("K'ril: asset manifest", () => {
  it('holds every npc, seq, spotanim and sound the fight emits', () => {
    const m = krilEncounter.assets({});
    const seqs = new Set<number>(), spots = new Set<number>(), sounds = new Set<number>();
    // Unprayed, Protect from Melee (the smash) and Protect from Magic (the splashes); every npc dies at the end.
    for (const lo of [loadout(), meleePrayer, magePrayer]) {
      const r = start(lo === meleePrayer || lo === magePrayer ? PRAY_MELEE : {}, 5, lo);
      for (let i = 0; i < 300; i++) {
        r.heal();
        if (i === 250) for (const n of [...r.engine.world.npcs]) r.ctx().damageNpc(n, 999, { kind: 'player', pid: 0 });
        r.engine.runTick([]);
        const snap = r.engine.snapshot();
        for (const a of snap.actors) {
          if (a.kind === 'npc' && a.actionSeq) seqs.add(a.actionSeq.seqId);
          for (const s of a.spotAnims) if (a.kind === 'npc' || Object.values(SPOT).some((id) => id === s.spotAnimId)) spots.add(s.spotAnimId);
        }
        for (const p of snap.projectiles) if (p.source !== snap.localPlayer) spots.add(p.spotAnimId);
        for (const s of snap.sounds) if (s.tile || Object.values(SOUND).some((id) => id === s.soundId)) sounds.add(s.soundId);
      }
      if (lo === meleePrayer) expect(r.s().attacks.some((a) => a.kind === 'smash')).toBe(true);
    }
    const r = start();
    runN(r, GUARD_SPAWN_DELAY);
    for (const n of r.engine.world.npcs) {
      expect(m.npcs).toContain(n.spawn.npcId);
      seqs.add(n.spawn.standSeq);
      seqs.add(n.spawn.walkSeq);
    }
    for (const id of seqs) if (id > 0) expect(m.seqs, `seq ${id}`).toContain(id);
    for (const id of spots) expect(m.spotAnims, `spot ${id}`).toContain(id);
    for (const id of sounds) expect(m.sounds, `sound ${id}`).toContain(id);
    expect(spots).toEqual(new Set(Object.values(SPOT)));
    expect(m.npcs).toContain(krilEncounter.info.lobbyNpcId);
    expect(m.regions).toEqual(krilEncounter.regions({}));
  });
});
