import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type HitsplatView } from '../../shared';
import { computeLayout } from './layout';
import { createDpsCounter, formatDamage, formatDps, formatElapsed } from './dpsCounter';

const base = DEFAULT_SETTINGS.plugins.dpsCounter;
type Key = `p${number}` | `n${number}`;
const hit = (target: Key, value: number, mine = true): HitsplatView => ({ target, kind: value > 0 ? 'damage' : 'block', value, mine, startCycle: 0 });
const actor = (key: Key, o: { boss?: true; dead?: boolean } = {}) => ({ key, kind: key.startsWith('p') ? ('player' as const) : ('npc' as const), name: key === 'p0' ? 'Zuk Slayer' : key, dead: o.dead ?? false, ...(o.boss ? { boss: true as const } : {}) });
const snap = (tick: number, hitsplats: HitsplatView[], actors = [actor('p0'), actor('n1', { boss: true }), actor('n2')]) => ({ tick, hitsplats, actors, localPlayer: 'p0' });

describe('DPS Counter', () => {
  it('is off by default with every option off, as in RuneLite', () => {
    expect(base).toEqual({ on: false, showDamage: false, autoPause: false, autoReset: false, bossDamage: false });
  });

  it('counts the damage the player deals to npcs and the DPS from the first hit', () => {
    const c = createDpsCounter();
    expect(c.view(1)).toBeNull();
    c.ingest(snap(10, [hit('n1', 30)]), base);
    c.ingest(snap(14, [hit('n2', 20), hit('p0', 5)]), base);
    c.ingest(snap(14, [hit('n1', 4, false)]), base);
    const v = c.view(20)!;
    expect(v).toMatchObject({ name: 'Zuk Slayer', damage: 50, paused: false });
    // 10 ticks = 6 s.
    expect(v.dps).toBeCloseTo(50 / 6);
    expect(c.view(10)!.dps).toBe(0);
  });

  it('starts the clock on a miss and counts only boss damage when asked', () => {
    const c = createDpsCounter();
    c.ingest(snap(5, [hit('n1', 0)]), base);
    expect(c.view(5)).toMatchObject({ damage: 0 });
    const b = createDpsCounter();
    b.ingest(snap(5, [hit('n2', 40), hit('n1', 10)]), { ...base, bossDamage: true });
    expect(b.view(5)!.damage).toBe(10);
  });

  it('pauses when a boss dies and goes on from the pause with the next hit', () => {
    const c = createDpsCounter();
    const o = { ...base, autoPause: true };
    c.ingest(snap(10, [hit('n1', 100)]), o);
    c.ingest(snap(20, [], [actor('p0'), actor('n1', { boss: true, dead: true })]), o);
    expect(c.view(40)).toMatchObject({ paused: true, seconds: 6 });
    c.ingest(snap(50, [hit('n2', 10)]), o);
    const v = c.view(50)!;
    expect(v).toMatchObject({ paused: false, damage: 110 });
    expect(v.seconds).toBeCloseTo(6);
  });

  it('resets when a boss dies with auto reset, and when the fight restarts', () => {
    const c = createDpsCounter();
    c.ingest(snap(10, [hit('n1', 100)]), { ...base, autoReset: true });
    c.ingest(snap(12, [], [actor('p0'), actor('n1', { boss: true, dead: true })]), { ...base, autoReset: true });
    expect(c.view(12)).toBeNull();
    c.ingest(snap(30, [hit('n2', 7)]), base);
    c.ingest(snap(1, []), base);
    expect(c.view(1)).toBeNull();
  });

  it('formats like RuneLite', () => {
    expect(formatDps(12.345)).toBe('12.3');
    expect(formatDamage(1234567)).toBe('1,234,567');
    expect(formatElapsed(75)).toBe('1:15');
    expect(formatElapsed(3725)).toBe('1:02:05');
  });

  it('has its own movable spot in every layout, inside the screen and clear of the boss bar', () => {
    for (const name of ['fixed', 'resizable-classic', 'resizable-modern'] as const) {
      const L = computeLayout(name, 1280, 720, 1);
      const d = L.overlays.dpsCounter;
      const b = L.overlays.bossBar;
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.x + d.w < b.x || d.y >= b.y + b.h).toBe(true);
    }
  });
});
