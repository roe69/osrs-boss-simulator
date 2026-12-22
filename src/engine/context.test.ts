// EncounterContext commands the bosses after Jad need: damage ranges, prayed ranges, cancellable hits, fixed
// damage, runtime collision and locs, disabled prayers, overlays and unattackable npcs.

import { describe, expect, it } from 'vitest';
import type { CombatEvent, EncounterContext, HitSpec, TickReport } from '../shared';
import { createCollisionMap } from './collision';
import { createEngine } from './engine';
import { JAD_COMBAT, loadout, pk, scripted, spawnAt } from './enginetest';
import { createItemTables } from './items/table';
import { NO_ASSETS } from './state';

const START = { x: 3010, y: 3010, plane: 0 };
const NPC_AT = { x: 3020, y: 3020, plane: 0 };

function setup(onCreate?: (c: EncounterContext) => void, attackable?: boolean) {
  let ctx!: EncounterContext;
  const shared = createCollisionMap(3000, 3000, 64, 64);
  const engine = createEngine();
  const npc = { ...spawnAt(NPC_AT, 1), ...(attackable === false ? { attackable } : {}) };
  engine.start({
    encounter: scripted({ start: START, npc, onCreate: (c) => ((ctx = c), onCreate?.(c)) }),
    options: {}, loadout: loadout(), collision: shared, items: createItemTables(), assets: NO_ASSETS, seed: 7,
  });
  return { engine, ctx: () => ctx, shared };
}

const hit = (over: Partial<HitSpec>): HitSpec => ({
  source: { kind: 'npc', index: 0 }, target: { kind: 'player', pid: 0 }, style: 'typeless', maxHit: 10, prayerTick: 1, applyTick: 1,
  accuracy: 'always', blockedByPrayer: false, capped: false, label: 'test', ...over,
});
const hitsOn = (r: TickReport) => r.events.filter((e): e is Extract<CombatEvent, { kind: 'hit' }> => e.kind === 'hit' && e.target.kind === 'player');

describe('EncounterContext', () => {
  it('rolls minHit..maxHit, and the prayed range when the protection prayer is on', () => {
    for (let i = 0; i < 30; i++) {
      const s = setup();
      s.ctx().queueHit(hit({ minHit: 5, maxHit: 10 }));
      const d = hitsOn(s.engine.runTick([]))[0]!.damage;
      expect(d).toBeGreaterThanOrEqual(5);
      expect(d).toBeLessThanOrEqual(10);
    }
    const s = setup();
    s.ctx().queueHit(hit({ style: 'magic', blockedByPrayer: true, minHit: 20, maxHit: 51, prayed: { minHit: 5, maxHit: 11 } }));
    const h = hitsOn(s.engine.runTick([pk.pray('protect_from_magic')]))[0]!;
    expect(h.prayed).toBe('protect_from_magic');
    expect(h.damage).toBeGreaterThanOrEqual(5);
    expect(h.damage).toBeLessThanOrEqual(11);
  });

  it('setNpcOverhead shows on the npc view; setBossBarExtra rides on the boss bar until cleared', () => {
    const s = setup();
    const n = s.engine.world.npcs[0]!;
    s.ctx().setNpcOverhead(n, 'melee');
    s.engine.runTick([]);
    expect(s.engine.snapshot().actors.find((a) => a.key === n.key)!.overhead).toBe('melee');
    s.ctx().setNpcOverhead(n, null);
    s.ctx().setBossBarExtra({ value: 4, max: 96 });
    s.engine.runTick([]);
    expect(s.engine.snapshot().actors.find((a) => a.key === n.key)!.overhead).toBeNull();
    const bar = s.engine.snapshot().bossBar;
    if (bar) expect(bar.extra).toEqual({ value: 4, max: 96 });
    s.ctx().setBossBarExtra(null);
    s.engine.runTick([]);
    expect(s.engine.snapshot().bossBar?.extra).toBeUndefined();
  });

  it('setScreenDarkness rides on the snapshot while above 0, clamped to 255', () => {
    const s = setup();
    expect('screenDarkness' in s.engine.snapshot()).toBe(false);
    s.ctx().setScreenDarkness(300);
    s.engine.runTick([]);
    expect(s.engine.snapshot().screenDarkness).toBe(255);
    s.ctx().setScreenDarkness(0);
    s.engine.runTick([]);
    expect('screenDarkness' in s.engine.snapshot()).toBe(false);
    expect('screenFade' in s.engine.snapshot()).toBe(false);
  });

  it('setScreenDarkness with client cycles carries screenFade, dropped again by a call without', () => {
    const s = setup();
    s.ctx().setScreenDarkness(255, 50);
    s.engine.runTick([]);
    expect(s.engine.snapshot()).toMatchObject({ screenDarkness: 255, screenFade: 50 });
    s.ctx().setScreenDarkness(0, 50);
    s.engine.runTick([]);
    expect('screenDarkness' in s.engine.snapshot()).toBe(false);
    expect(s.engine.snapshot().screenFade).toBe(50);
    s.ctx().setScreenDarkness(100);
    s.engine.runTick([]);
    expect('screenFade' in s.engine.snapshot()).toBe(false);
  });

  /** How many of `n` identical hits queued on one tick roll accurate against the player. */
  const landed = (n: number, over: Partial<HitSpec>): number => {
    const s = setup();
    let accurate = 0;
    const onRoll: HitSpec['onRoll'] = (roll) => void (roll.accuracy === 'hit' && accurate++);
    for (let i = 0; i < n; i++) s.ctx().queueHit(hit({ style: 'melee', accuracy: 'roll', maxHit: 0, onRoll, ...over }));
    s.engine.runTick([]);
    return accurate;
  };

  it('a fixed hitChance replaces the accuracy roll: 0 never hits, 1 always does', () => {
    expect(landed(200, { hitChance: 0 })).toBe(0);
    expect(landed(200, { hitChance: 1 })).toBe(200);
    expect(Math.abs(landed(2000, { hitChance: 0.5 }) - 1000)).toBeLessThan(100);
  });

  it('defenceBypass lowers the Defence level the accuracy roll is made against', () => {
    const none = landed(4000, {});
    const third = landed(4000, { defenceBypass: 0.33 });
    const twoThirds = landed(4000, { defenceBypass: 0.66 });
    expect(third).toBeGreaterThan(none);
    expect(twoThirds).toBeGreaterThan(third);
  });

  it('queueHitIf drops the hit when cancelIf is true at prayerTick', () => {
    const s = setup();
    let cancel = false;
    s.ctx().queueHitIf(hit({ minHit: 3, maxHit: 3, prayerTick: 2, applyTick: 2 }), () => cancel);
    s.engine.runTick([]);
    cancel = true;
    expect(hitsOn(s.engine.runTick([]))).toHaveLength(0);
  });

  it('damageNpc lands now; setNpcHp and spawn hp set the pool; the npc dies at 0', () => {
    const s = setup();
    const n = s.engine.world.npcs[0]!;
    s.ctx().setNpcHp(n, 100);
    expect(n.hp).toBe(100);
    s.ctx().damageNpc(n, 100, { kind: 'player', pid: 0 });
    expect(n.dead).toBe(true);
    const t = setup((c) => c.spawnNpc({ ...spawnAt(START, 1), hp: 40 }));
    expect(t.engine.world.npcs[1]!.hp).toBe(40);
    expect(t.engine.world.npcs[1]!.maxHp).toBe(JAD_COMBAT.hitpoints);
  });

  it('setBlocked and added locs change only this run, never the shared arena map', () => {
    const s = setup();
    const tile = { x: 3011, y: 3010, plane: 0 };
    s.ctx().setBlocked(tile, true);
    expect(s.engine.world.collision.flags(3011, 3010, 0) & 0x100).toBe(0x100);
    expect(s.shared.flags(3011, 3010, 0)).toBe(0);
    s.ctx().setBlocked(tile, false);
    expect(s.engine.world.collision.flags(3011, 3010, 0)).toBe(0);
    s.ctx().addLoc({ id: 1, tile, shape: 10, rotation: 0 });
    expect(s.engine.snapshot().locs).toHaveLength(0); // snapshots are per tick
    s.engine.runTick([]);
    s.ctx().locAnim(tile, 7560);
    s.engine.runTick([]);
    expect(s.engine.snapshot().locs).toEqual([{ id: 1, tile, shape: 10, rotation: 0, seq: { seqId: 7560, startCycle: 30 } }]);
    s.ctx().removeLoc({ x: 3030, y: 3030, plane: 0 }, 10);
    s.engine.runTick([]);
    expect(s.engine.snapshot().removedLocs).toEqual(['3030,3030,0,10']);
  });

  it('a disabled prayer is refused with the message until its tick', () => {
    const s = setup();
    s.ctx().disablePrayer('protect_from_melee', 2, 'Nope!');
    const r = s.engine.runTick([pk.pray('protect_from_melee')]);
    expect(r.refused).toHaveLength(1);
    expect(s.engine.snapshot().chat.map((c) => c.text)).toContain('Nope!');
    s.engine.runTick([]);
    const ok = s.engine.runTick([pk.pray('protect_from_melee')]);
    expect(ok.refused).toHaveLength(0);
  });

  it('an unattackable npc refuses Attack and its flag reaches the snapshot', () => {
    const s = setup(undefined, false);
    const r = s.engine.runTick([pk.attack(0)]);
    expect(r.refused.map((x) => x.reason)).toEqual(['npc cannot be attacked']);
    expect(s.engine.snapshot().actors.find((a) => a.key === 'n0')!.attackable).toBe(false);
  });

  it('say shows overhead text and a tag-free chat line', () => {
    // Said during create: tick 1 keeps what create logged.
    const s = setup((c) => c.say(c.world.npcs[0]!, '<col=ff0000>Hi'));
    s.engine.runTick([]);
    const snap = s.engine.snapshot();
    expect(snap.actors.find((a) => a.key === 'n0')!.overheadText).toBe('<col=ff0000>Hi');
    expect(snap.chat.map((c) => c.text)).toContain('Hi');
    expect(snap.overlay).toEqual([]);
  });

  it('modifyPlayer caps hitpoints (Frailty) and heals stop at the cap', () => {
    const s = setup((c) => c.modifyPlayer({ maxHitpoints: 89 }));
    const hp = s.engine.world.player.skills.hitpoints;
    expect([hp.base, hp.current]).toEqual([89, 89]);
    s.ctx().healPlayer(20, true);
    expect(hp.current).toBe(89);
  });
});
